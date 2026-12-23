//! The OS-independent pairing sequence (spec §7.3):
//! scan for the board → authenticate with the PRT-14 PIN → enable the HID
//! service → wait for the HID device.

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use crate::address::BtAddress;
use crate::api::{BluetoothApi, FoundDevice, HidProbe, PairingClock};
use crate::error::{BtError, BtErrorKind, PairingError, PairingFailure};
use crate::pin::{PinSource, pairing_pin};

/// Bluetooth name of the board (PRT-02).
pub const BOARD_NAME: &str = "Nintendo RVL-WBC-01";

/// Name prefix of the Wii Remote variants (PRT-02 notes).
pub const WII_REMOTE_NAME_PREFIX: &str = "Nintendo RVL-CNT-01";

/// What a scanned device is, from its name (PRT-02).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeviceKind {
    /// The balance board.
    BalanceBoard,
    /// A Wii Remote: same protocol, not a board.
    WiiRemote,
    /// Anything else.
    Other,
}

/// Classifies a device by its exact Bluetooth name (PRT-02).
#[must_use]
pub fn classify_name(name: &str) -> DeviceKind {
    let name = name.trim();
    if name == BOARD_NAME {
        DeviceKind::BalanceBoard
    } else if name.starts_with(WII_REMOTE_NAME_PREFIX) {
        DeviceKind::WiiRemote
    } else {
        DeviceKind::Other
    }
}

/// Settings of the pairing sequence. Every value that depends on a `verify`
/// fact stays configurable (CLAUDE.md, "Facts versus memory").
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PairingConfig {
    /// PIN variants to try, in order (PRT-14, `verify`). Default: the host
    /// address first (SYNC pairing), then the board address.
    pub pin_sources: Vec<PinSource>,
    /// Authentication attempts per PIN variant, and attempts to enable the HID
    /// service.
    pub attempts: u32,
    /// How long to keep scanning for the board.
    pub scan_timeout: Duration,
    /// Length of one inquiry.
    pub inquiry: Duration,
    /// How long to wait for the HID device after the HID service is enabled.
    pub hid_timeout: Duration,
    /// Pause between retries and between HID polls.
    pub poll_interval: Duration,
    /// Forget a board the OS already remembers before pairing it again. A
    /// stale pairing is a common cause of failure on Windows (spec §20).
    pub remove_stale: bool,
}

impl Default for PairingConfig {
    fn default() -> Self {
        Self {
            pin_sources: vec![
                PinSource::HostAddressReversed,
                PinSource::BoardAddressReversed,
            ],
            attempts: 2,
            scan_timeout: Duration::from_secs(30),
            // Four 1.28 s inquiry units.
            inquiry: Duration::from_millis(5_120),
            hid_timeout: Duration::from_secs(20),
            poll_interval: Duration::from_millis(500),
            remove_stale: true,
        }
    }
}

/// Progress shown by the pairing assistant.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PairingStep {
    /// Scanning; `round` counts inquiries from 1.
    Scanning {
        /// Inquiry number.
        round: u32,
    },
    /// The board answered.
    Found {
        /// Board address.
        address: BtAddress,
    },
    /// Forgetting the OS's old pairing of the board.
    RemovingStale,
    /// Authenticating with one PIN variant.
    Authenticating {
        /// PIN variant tried.
        pin_source: PinSource,
        /// Attempt number for this variant, from 1.
        attempt: u32,
    },
    /// Enabling the HID service.
    EnablingHidService,
    /// Waiting for the OS to create the HID device.
    WaitingForHid,
    /// Done: the HID device exists.
    Paired,
}

/// One line of the pairing diagnostics. Never holds personal data: no device
/// names other than the board's, no host address, board address redacted.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DiagnosticEntry {
    /// Milliseconds since the sequence started.
    pub t_ms: u64,
    /// What happened.
    pub event: String,
}

/// A successful pairing.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PairingOutcome {
    /// Board address.
    pub board: BtAddress,
    /// PIN variant that worked; `None` when the OS already held a pairing
    /// that was kept (`remove_stale` off).
    pub pin_source: Option<PinSource>,
    /// Authentication attempts made, all variants together.
    pub auth_attempts: u32,
    /// What happened, for the J+21 results (step WBT-2).
    pub diagnostics: Vec<DiagnosticEntry>,
}

/// Runs the pairing sequence.
#[derive(Debug, Clone)]
pub struct Pairer<C> {
    config: PairingConfig,
    clock: C,
}

struct Run<'a, C> {
    clock: &'a C,
    cancel: &'a AtomicBool,
    diagnostics: Vec<DiagnosticEntry>,
}

impl<C: PairingClock> Run<'_, C> {
    fn log(&mut self, event: impl Into<String>) {
        let t_ms = u64::try_from(self.clock.elapsed().as_millis()).unwrap_or(u64::MAX);
        self.diagnostics.push(DiagnosticEntry {
            t_ms,
            event: event.into(),
        });
    }

    fn fail(&mut self, failure: PairingFailure, last_error: Option<BtError>) -> PairingError {
        self.log(format!("failed: {}", failure.as_str()));
        PairingError {
            failure,
            last_error,
            diagnostics: std::mem::take(&mut self.diagnostics),
        }
    }

    fn check_cancel(&mut self) -> Result<(), PairingError> {
        if self.cancel.load(Ordering::SeqCst) {
            Err(self.fail(PairingFailure::Cancelled, None))
        } else {
            Ok(())
        }
    }

    fn fail_on_fatal(&mut self, err: &BtError) -> Result<(), PairingError> {
        match err.kind {
            BtErrorKind::NoAdapter => Err(self.fail(PairingFailure::NoAdapter, Some(err.clone()))),
            BtErrorKind::Cancelled => Err(self.fail(PairingFailure::Cancelled, Some(err.clone()))),
            _ => Ok(()),
        }
    }
}

impl<C: PairingClock> Pairer<C> {
    /// A pairer with its settings and clock.
    pub fn new(config: PairingConfig, clock: C) -> Self {
        Self { config, clock }
    }

    /// The settings.
    #[must_use]
    pub fn config(&self) -> &PairingConfig {
        &self.config
    }

    /// Runs the whole sequence. `cancel` stops it at the next step;
    /// `observer` sees each step as it starts.
    ///
    /// # Errors
    /// A [`PairingError`] saying where it stopped, with its diagnostics.
    pub fn run(
        &self,
        api: &mut impl BluetoothApi,
        probe: &mut impl HidProbe,
        cancel: &AtomicBool,
        observer: &mut dyn FnMut(&PairingStep),
    ) -> Result<PairingOutcome, PairingError> {
        let mut run = Run {
            clock: &self.clock,
            cancel,
            diagnostics: Vec::new(),
        };
        run.log("start");

        let host = match api.host_address() {
            Ok(host) => host,
            Err(err) => {
                let failure = if err.kind == BtErrorKind::NoAdapter {
                    PairingFailure::NoAdapter
                } else {
                    run.log(format!("host address: {err}"));
                    PairingFailure::NoAdapter
                };
                return Err(run.fail(failure, Some(err)));
            }
        };
        run.log("adapter ready");

        let mut board = self.find_board(&mut run, api, observer)?;
        observer(&PairingStep::Found {
            address: board.address,
        });
        run.log(format!(
            "board {} (remembered: {}, authenticated: {}, connected: {})",
            board.address.redacted(),
            board.remembered,
            board.authenticated,
            board.connected
        ));

        if board.remembered && self.config.remove_stale {
            run.check_cancel()?;
            observer(&PairingStep::RemovingStale);
            match api.remove_device(board.address) {
                Ok(()) => run.log("old pairing removed"),
                Err(err) => {
                    run.fail_on_fatal(&err)?;
                    run.log(format!("remove old pairing: {err}"));
                }
            }
            board.remembered = false;
            board.authenticated = false;
        }

        let (pin_source, auth_attempts) = if board.authenticated {
            run.log("kept the existing pairing");
            (None, 0)
        } else {
            let (source, attempts) = self.authenticate(&mut run, api, &board, host, observer)?;
            (Some(source), attempts)
        };

        self.enable_hid(&mut run, api, &board, observer)?;
        self.wait_for_hid(&mut run, probe, observer)?;

        observer(&PairingStep::Paired);
        run.log("paired");
        Ok(PairingOutcome {
            board: board.address,
            pin_source,
            auth_attempts,
            diagnostics: run.diagnostics,
        })
    }

    fn find_board(
        &self,
        run: &mut Run<'_, C>,
        api: &mut impl BluetoothApi,
        observer: &mut dyn FnMut(&PairingStep),
    ) -> Result<FoundDevice, PairingError> {
        let mut saw_wii_remote = false;
        let mut last_error = None;
        let mut round = 0;
        loop {
            run.check_cancel()?;
            round += 1;
            observer(&PairingStep::Scanning { round });
            match api.scan(self.config.inquiry) {
                Ok(devices) => {
                    let mut boards = 0;
                    let mut remotes = 0;
                    let mut found = None;
                    for device in &devices {
                        match classify_name(&device.name) {
                            DeviceKind::BalanceBoard => {
                                boards += 1;
                                found.get_or_insert_with(|| device.clone());
                            }
                            DeviceKind::WiiRemote => remotes += 1,
                            DeviceKind::Other => {}
                        }
                    }
                    saw_wii_remote |= remotes > 0;
                    run.log(format!(
                        "scan {round}: {} device(s), {boards} board(s), {remotes} Wii Remote(s)",
                        devices.len()
                    ));
                    if let Some(board) = found {
                        return Ok(board);
                    }
                }
                Err(err) => {
                    run.fail_on_fatal(&err)?;
                    run.log(format!("scan {round}: {err}"));
                    last_error = Some(err);
                    self.clock.sleep(self.config.poll_interval);
                }
            }
            if self.clock.elapsed() >= self.config.scan_timeout {
                return Err(run.fail(PairingFailure::BoardNotFound { saw_wii_remote }, last_error));
            }
        }
    }

    fn authenticate(
        &self,
        run: &mut Run<'_, C>,
        api: &mut impl BluetoothApi,
        board: &FoundDevice,
        host: BtAddress,
        observer: &mut dyn FnMut(&PairingStep),
    ) -> Result<(PinSource, u32), PairingError> {
        let mut total = 0;
        let mut last_error = None;
        for &pin_source in &self.config.pin_sources {
            for attempt in 1..=self.config.attempts {
                run.check_cancel()?;
                total += 1;
                observer(&PairingStep::Authenticating {
                    pin_source,
                    attempt,
                });
                let pin = pairing_pin(pin_source, host, board.address);
                match api.authenticate(board, pin) {
                    Ok(()) => {
                        run.log(format!(
                            "authenticated with {}, attempt {attempt}",
                            pin_source.as_str()
                        ));
                        return Ok((pin_source, total));
                    }
                    Err(err) => {
                        run.fail_on_fatal(&err)?;
                        run.log(format!("{}, attempt {attempt}: {err}", pin_source.as_str()));
                        last_error = Some(err);
                        self.clock.sleep(self.config.poll_interval);
                    }
                }
            }
        }
        Err(run.fail(PairingFailure::AuthenticationFailed, last_error))
    }

    fn enable_hid(
        &self,
        run: &mut Run<'_, C>,
        api: &mut impl BluetoothApi,
        board: &FoundDevice,
        observer: &mut dyn FnMut(&PairingStep),
    ) -> Result<(), PairingError> {
        observer(&PairingStep::EnablingHidService);
        let mut last_error = None;
        for attempt in 1..=self.config.attempts.max(1) {
            run.check_cancel()?;
            match api.enable_hid_service(board) {
                Ok(()) => {
                    run.log(format!("HID service enabled, attempt {attempt}"));
                    return Ok(());
                }
                Err(err) => {
                    run.fail_on_fatal(&err)?;
                    run.log(format!("enable HID service, attempt {attempt}: {err}"));
                    last_error = Some(err);
                    self.clock.sleep(self.config.poll_interval);
                }
            }
        }
        Err(run.fail(PairingFailure::HidServiceFailed, last_error))
    }

    fn wait_for_hid(
        &self,
        run: &mut Run<'_, C>,
        probe: &mut impl HidProbe,
        observer: &mut dyn FnMut(&PairingStep),
    ) -> Result<(), PairingError> {
        observer(&PairingStep::WaitingForHid);
        let deadline = self.clock.elapsed() + self.config.hid_timeout;
        loop {
            run.check_cancel()?;
            if probe.hid_device_present() {
                run.log("HID device present");
                return Ok(());
            }
            if self.clock.elapsed() >= deadline {
                return Err(run.fail(PairingFailure::HidDeviceTimeout, None));
            }
            self.clock.sleep(self.config.poll_interval);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;
    use std::collections::VecDeque;

    const HOST: BtAddress = BtAddress([0x11, 0x22, 0x33, 0x44, 0x55, 0x66]);
    const BOARD: BtAddress = BtAddress([0x00, 0x1F, 0x32, 0xAA, 0xBB, 0xCC]);

    /// Virtual clock: `sleep` advances time, nothing waits.
    #[derive(Default)]
    struct VirtualClock(Cell<Duration>);

    impl PairingClock for VirtualClock {
        fn elapsed(&self) -> Duration {
            self.0.get()
        }
        fn sleep(&self, duration: Duration) {
            self.0.set(self.0.get() + duration);
        }
    }

    #[derive(Debug, Clone, PartialEq, Eq)]
    enum Call {
        Host,
        Scan,
        Remove(BtAddress),
        Auth([u8; 6]),
        EnableHid,
    }

    /// Mock OS. Each queue gives the next result; an empty queue means `Ok`.
    struct MockApi<'c> {
        clock: &'c VirtualClock,
        host: Result<BtAddress, BtError>,
        scans: VecDeque<Result<Vec<FoundDevice>, BtError>>,
        auths: VecDeque<Result<(), BtError>>,
        enables: VecDeque<Result<(), BtError>>,
        remove: Result<(), BtError>,
        calls: Vec<Call>,
    }

    impl<'c> MockApi<'c> {
        fn new(clock: &'c VirtualClock) -> Self {
            Self {
                clock,
                host: Ok(HOST),
                scans: VecDeque::new(),
                auths: VecDeque::new(),
                enables: VecDeque::new(),
                remove: Ok(()),
                calls: Vec::new(),
            }
        }
    }

    impl BluetoothApi for MockApi<'_> {
        fn host_address(&mut self) -> Result<BtAddress, BtError> {
            self.calls.push(Call::Host);
            self.host.clone()
        }
        fn scan(&mut self, inquiry: Duration) -> Result<Vec<FoundDevice>, BtError> {
            self.calls.push(Call::Scan);
            self.clock.sleep(inquiry);
            self.scans.pop_front().unwrap_or_else(|| Ok(Vec::new()))
        }
        fn remove_device(&mut self, address: BtAddress) -> Result<(), BtError> {
            self.calls.push(Call::Remove(address));
            self.remove.clone()
        }
        fn authenticate(&mut self, _device: &FoundDevice, pin: [u8; 6]) -> Result<(), BtError> {
            self.calls.push(Call::Auth(pin));
            self.auths.pop_front().unwrap_or(Ok(()))
        }
        fn enable_hid_service(&mut self, _device: &FoundDevice) -> Result<(), BtError> {
            self.calls.push(Call::EnableHid);
            self.enables.pop_front().unwrap_or(Ok(()))
        }
    }

    /// HID probe that answers `true` after `after` polls.
    struct Probe {
        after: u32,
        polls: u32,
    }

    impl HidProbe for Probe {
        fn hid_device_present(&mut self) -> bool {
            self.polls += 1;
            self.polls > self.after
        }
    }

    fn device(name: &str, address: BtAddress) -> FoundDevice {
        FoundDevice {
            address,
            name: name.to_owned(),
            connected: false,
            remembered: false,
            authenticated: false,
        }
    }

    fn board() -> FoundDevice {
        device(BOARD_NAME, BOARD)
    }

    fn err(kind: BtErrorKind) -> BtError {
        BtError::new(kind, "mock")
    }

    fn run(
        api: &mut MockApi<'_>,
        clock: &VirtualClock,
        config: PairingConfig,
        probe_after: u32,
    ) -> (Result<PairingOutcome, PairingError>, Vec<PairingStep>) {
        let pairer = Pairer::new(config, ClockRef(clock));
        let mut steps = Vec::new();
        let mut probe = Probe {
            after: probe_after,
            polls: 0,
        };
        let cancel = AtomicBool::new(false);
        let result = pairer.run(api, &mut probe, &cancel, &mut |s| steps.push(s.clone()));
        (result, steps)
    }

    /// Lets the pairer and the mock share one virtual clock.
    struct ClockRef<'c>(&'c VirtualClock);

    impl PairingClock for ClockRef<'_> {
        fn elapsed(&self) -> Duration {
            self.0.elapsed()
        }
        fn sleep(&self, duration: Duration) {
            self.0.sleep(duration);
        }
    }

    #[test]
    fn prt02_names_classify_devices() {
        assert_eq!(
            classify_name("Nintendo RVL-WBC-01"),
            DeviceKind::BalanceBoard
        );
        assert_eq!(classify_name("Nintendo RVL-CNT-01"), DeviceKind::WiiRemote);
        assert_eq!(
            classify_name("Nintendo RVL-CNT-01-TR"),
            DeviceKind::WiiRemote
        );
        assert_eq!(classify_name("Headphones"), DeviceKind::Other);
        assert_eq!(classify_name(""), DeviceKind::Other);
    }

    #[test]
    fn default_config_tries_the_host_pin_first() {
        let config = PairingConfig::default();
        assert_eq!(
            config.pin_sources,
            vec![
                PinSource::HostAddressReversed,
                PinSource::BoardAddressReversed
            ]
        );
        assert!(config.remove_stale);
    }

    #[test]
    fn prt14_happy_path_pairs_with_the_host_address_pin() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans
            .push_back(Ok(vec![device("Phone", HOST), board()]));
        let (result, steps) = run(&mut api, &clock, PairingConfig::default(), 2);

        let outcome = result.ok();
        assert_eq!(outcome.as_ref().map(|o| o.board), Some(BOARD));
        assert_eq!(
            outcome.as_ref().and_then(|o| o.pin_source),
            Some(PinSource::HostAddressReversed)
        );
        assert_eq!(outcome.as_ref().map(|o| o.auth_attempts), Some(1));
        assert_eq!(
            api.calls,
            vec![
                Call::Host,
                Call::Scan,
                Call::Auth([0x66, 0x55, 0x44, 0x33, 0x22, 0x11]),
                Call::EnableHid,
            ]
        );
        assert_eq!(
            steps,
            vec![
                PairingStep::Scanning { round: 1 },
                PairingStep::Found { address: BOARD },
                PairingStep::Authenticating {
                    pin_source: PinSource::HostAddressReversed,
                    attempt: 1,
                },
                PairingStep::EnablingHidService,
                PairingStep::WaitingForHid,
                PairingStep::Paired,
            ]
        );
    }

    #[test]
    fn diagnostics_hold_no_personal_data() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans
            .push_back(Ok(vec![device("Antoine's phone", HOST), board()]));
        let (result, _) = run(&mut api, &clock, PairingConfig::default(), 0);
        let text = result
            .map(|o| o.diagnostics)
            .unwrap_or_default()
            .iter()
            .map(|d| format!("{} {}", d.t_ms, d.event))
            .collect::<Vec<_>>()
            .join(
                "
",
            );
        assert!(text.contains("XX:XX:XX:XX:BB:CC"), "{text}");
        assert!(!text.contains("phone"), "{text}");
        assert!(!text.contains(&HOST.to_string()), "{text}");
        assert!(!text.contains(&BOARD.to_string()), "{text}");
        assert!(!text.contains("66 55"), "{text}");
    }

    #[test]
    fn prt14_falls_back_to_the_board_address_pin() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans.push_back(Ok(vec![board()]));
        api.auths.extend([
            Err(err(BtErrorKind::AuthenticationRejected)),
            Err(err(BtErrorKind::Timeout)),
            Ok(()),
        ]);
        let (result, _) = run(&mut api, &clock, PairingConfig::default(), 0);
        let outcome = result.ok();
        assert_eq!(
            outcome.as_ref().and_then(|o| o.pin_source),
            Some(PinSource::BoardAddressReversed)
        );
        assert_eq!(outcome.map(|o| o.auth_attempts), Some(3));
        let pins: Vec<Call> = api
            .calls
            .into_iter()
            .filter(|c| matches!(c, Call::Auth(_)))
            .collect();
        assert_eq!(
            pins,
            vec![
                Call::Auth([0x66, 0x55, 0x44, 0x33, 0x22, 0x11]),
                Call::Auth([0x66, 0x55, 0x44, 0x33, 0x22, 0x11]),
                Call::Auth([0xCC, 0xBB, 0xAA, 0x32, 0x1F, 0x00]),
            ]
        );
    }

    #[test]
    fn pin_order_is_configurable() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans.push_back(Ok(vec![board()]));
        let config = PairingConfig {
            pin_sources: vec![PinSource::BoardAddressReversed],
            ..PairingConfig::default()
        };
        let (result, _) = run(&mut api, &clock, config, 0);
        assert_eq!(
            result.ok().and_then(|o| o.pin_source),
            Some(PinSource::BoardAddressReversed)
        );
    }

    #[test]
    fn authentication_fails_after_every_variant_and_retry() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans.push_back(Ok(vec![board()]));
        api.auths
            .extend((0..4).map(|_| Err(err(BtErrorKind::AuthenticationRejected))));
        let (result, _) = run(&mut api, &clock, PairingConfig::default(), 0);
        let error = result.err();
        assert_eq!(
            error.as_ref().map(|e| e.failure),
            Some(PairingFailure::AuthenticationFailed)
        );
        assert_eq!(
            error
                .as_ref()
                .and_then(|e| e.last_error.as_ref())
                .map(|e| e.kind),
            Some(BtErrorKind::AuthenticationRejected)
        );
        assert!(!api.calls.contains(&Call::EnableHid));
    }

    #[test]
    fn keeps_scanning_until_the_board_answers() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans.extend([
            Ok(vec![device("Speaker", HOST)]),
            Err(err(BtErrorKind::Busy)),
            Ok(vec![board()]),
        ]);
        let (result, steps) = run(&mut api, &clock, PairingConfig::default(), 0);
        assert!(result.is_ok());
        assert!(steps.contains(&PairingStep::Scanning { round: 3 }));
    }

    #[test]
    fn board_not_found_after_the_scan_timeout() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans
            .push_back(Ok(vec![device("Nintendo RVL-CNT-01", HOST)]));
        let (result, steps) = run(&mut api, &clock, PairingConfig::default(), 0);
        let error = result.err();
        assert_eq!(
            error.as_ref().map(|e| e.failure),
            Some(PairingFailure::BoardNotFound {
                saw_wii_remote: true
            })
        );
        // 30 s timeout / 5.12 s inquiries = 6 rounds.
        assert_eq!(steps.last(), Some(&PairingStep::Scanning { round: 6 }));
        assert!(clock.elapsed() >= Duration::from_secs(30));
    }

    #[test]
    fn no_adapter_stops_at_once() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.host = Err(err(BtErrorKind::NoAdapter));
        let (result, steps) = run(&mut api, &clock, PairingConfig::default(), 0);
        assert_eq!(
            result.err().map(|e| e.failure),
            Some(PairingFailure::NoAdapter)
        );
        assert_eq!(steps, Vec::<PairingStep>::new());
    }

    #[test]
    fn a_host_address_error_is_reported_as_no_adapter() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.host = Err(err(BtErrorKind::Other));
        let (result, _) = run(&mut api, &clock, PairingConfig::default(), 0);
        let error = result.err();
        assert_eq!(
            error.as_ref().map(|e| e.failure),
            Some(PairingFailure::NoAdapter)
        );
        assert_eq!(
            error.and_then(|e| e.last_error).map(|e| e.kind),
            Some(BtErrorKind::Other)
        );
    }

    #[test]
    fn adapter_lost_during_the_scan_stops_at_once() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans.push_back(Err(err(BtErrorKind::NoAdapter)));
        let (result, _) = run(&mut api, &clock, PairingConfig::default(), 0);
        assert_eq!(
            result.err().map(|e| e.failure),
            Some(PairingFailure::NoAdapter)
        );
        assert_eq!(api.calls, vec![Call::Host, Call::Scan]);
    }

    #[test]
    fn os_cancel_during_authentication_is_a_cancel() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans.push_back(Ok(vec![board()]));
        api.auths.push_back(Err(err(BtErrorKind::Cancelled)));
        let (result, _) = run(&mut api, &clock, PairingConfig::default(), 0);
        assert_eq!(
            result.err().map(|e| e.failure),
            Some(PairingFailure::Cancelled)
        );
    }

    #[test]
    fn a_stale_pairing_is_removed_first() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        let mut stale = board();
        stale.remembered = true;
        stale.authenticated = true;
        api.scans.push_back(Ok(vec![stale]));
        api.remove = Err(err(BtErrorKind::NotFound));
        let (result, steps) = run(&mut api, &clock, PairingConfig::default(), 0);
        assert_eq!(
            result.ok().and_then(|o| o.pin_source),
            Some(PinSource::HostAddressReversed)
        );
        assert!(steps.contains(&PairingStep::RemovingStale));
        assert_eq!(api.calls[2], Call::Remove(BOARD));
    }

    #[test]
    fn an_existing_pairing_can_be_kept() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        let mut paired = board();
        paired.remembered = true;
        paired.authenticated = true;
        api.scans.push_back(Ok(vec![paired]));
        let config = PairingConfig {
            remove_stale: false,
            ..PairingConfig::default()
        };
        let (result, _) = run(&mut api, &clock, config, 0);
        let outcome = result.ok();
        assert_eq!(outcome.as_ref().map(|o| o.pin_source), Some(None));
        assert_eq!(outcome.map(|o| o.auth_attempts), Some(0));
        assert_eq!(api.calls, vec![Call::Host, Call::Scan, Call::EnableHid]);
    }

    #[test]
    fn hid_service_is_retried_then_fails() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans.push_back(Ok(vec![board()]));
        api.enables
            .extend([Err(err(BtErrorKind::Other)), Err(err(BtErrorKind::Busy))]);
        let (result, _) = run(&mut api, &clock, PairingConfig::default(), 0);
        assert_eq!(
            result.err().map(|e| e.failure),
            Some(PairingFailure::HidServiceFailed)
        );
        let enables = api.calls.iter().filter(|c| **c == Call::EnableHid).count();
        assert_eq!(enables, 2);
    }

    #[test]
    fn hid_service_retry_can_succeed() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans.push_back(Ok(vec![board()]));
        api.enables.push_back(Err(err(BtErrorKind::Busy)));
        let (result, _) = run(&mut api, &clock, PairingConfig::default(), 0);
        assert!(result.is_ok());
    }

    #[test]
    fn hid_device_timeout() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans.push_back(Ok(vec![board()]));
        let (result, _) = run(&mut api, &clock, PairingConfig::default(), u32::MAX);
        let error = result.err();
        assert_eq!(
            error.as_ref().map(|e| e.failure),
            Some(PairingFailure::HidDeviceTimeout)
        );
        assert_eq!(
            error
                .and_then(|e| e.diagnostics.last().cloned())
                .map(|d| d.event),
            Some("failed: hid-device-timeout".to_owned())
        );
    }

    #[test]
    fn cancel_stops_before_the_next_step() {
        let clock = VirtualClock::default();
        let mut api = MockApi::new(&clock);
        api.scans.push_back(Ok(vec![board()]));
        let pairer = Pairer::new(PairingConfig::default(), ClockRef(&clock));
        let cancel = AtomicBool::new(false);
        let mut probe = Probe { after: 0, polls: 0 };
        let result = pairer.run(&mut api, &mut probe, &cancel, &mut |step| {
            if matches!(step, PairingStep::Found { .. }) {
                cancel.store(true, Ordering::SeqCst);
            }
        });
        assert_eq!(
            result.err().map(|e| e.failure),
            Some(PairingFailure::Cancelled)
        );
        assert!(!api.calls.iter().any(|c| matches!(c, Call::Auth(_))));
        assert_eq!(pairer.config().attempts, 2);
    }
}
