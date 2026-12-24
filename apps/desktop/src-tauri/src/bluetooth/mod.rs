//! Bluetooth direct behind the Tauri commands (issue #57): the shapes the UI receives,
//! the open-board registry, and the per-OS backends.
//!
//! The interface is fixed on issue #57. Rust moves raw reports only; the board
//! initialisation stays in TypeScript (CLAUDE.md, invariant 2).

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Instant;

use bl_native_bt::{DeviceKind, FoundDevice, PairingOutcome, PairingStep, classify_name};
use serde::Serialize;

use crate::error::NativeError;

#[cfg(any(windows, test))]
mod hid_link;
#[cfg(target_os = "macos")]
mod macos;
#[cfg(windows)]
mod windows;

#[cfg(target_os = "macos")]
pub use macos::{open, pair, scan};
#[cfg(windows)]
pub use windows::{open, pair, scan};

/// A device seen by `bt_scan`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BtDevice {
    /// Address, `11:22:33:44:55:66`.
    pub address: String,
    /// Bluetooth name, possibly empty.
    pub name: String,
    /// `board`, `wiiRemote` or `other` (PRT-02).
    pub kind: &'static str,
    /// The OS already holds a pairing for it.
    pub paired: bool,
    /// Windows only: the HID path to pass to `transport_open` when the board's HID
    /// device is present now (#84). Absent on macOS, where the address is the id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hid_path: Option<String>,
}

impl BtDevice {
    /// Builds the UI shape from a scan result.
    #[must_use]
    pub fn new(address: String, name: String, paired: bool) -> Self {
        let kind = match classify_name(&name) {
            DeviceKind::BalanceBoard => "board",
            DeviceKind::WiiRemote => "wiiRemote",
            DeviceKind::Other => "other",
        };
        Self {
            address,
            name,
            kind,
            paired,
            hid_path: None,
        }
    }
}

impl From<&FoundDevice> for BtDevice {
    fn from(device: &FoundDevice) -> Self {
        Self::new(
            device.address.to_string(),
            device.name.clone(),
            device.authenticated || device.remembered,
        )
    }
}

/// One step of `bt_pair`, sent on its `onStep` channel.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "step",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum PairingStepEvent {
    /// Scanning; `round` counts inquiries from 1.
    Scanning {
        /// Inquiry number.
        round: u32,
    },
    /// The board answered.
    Found,
    /// Forgetting the OS's old pairing.
    RemovingStale,
    /// Authenticating with one PIN variant (PRT-14).
    Authenticating {
        /// `host-address-reversed` or `board-address-reversed`.
        pin_source: &'static str,
        /// Attempt number for this variant, from 1.
        attempt: u32,
    },
    /// Enabling the HID service (Windows).
    EnablingHidService,
    /// Waiting for the OS to create the HID device (Windows).
    WaitingForHid,
    /// Done.
    Paired,
}

impl From<&PairingStep> for PairingStepEvent {
    fn from(step: &PairingStep) -> Self {
        match step {
            PairingStep::Scanning { round } => Self::Scanning { round: *round },
            PairingStep::Found { .. } => Self::Found,
            PairingStep::RemovingStale => Self::RemovingStale,
            PairingStep::Authenticating {
                pin_source,
                attempt,
            } => Self::Authenticating {
                pin_source: pin_source.as_str(),
                attempt: *attempt,
            },
            PairingStep::EnablingHidService => Self::EnablingHidService,
            PairingStep::WaitingForHid => Self::WaitingForHid,
            PairingStep::Paired => Self::Paired,
        }
    }
}

/// One line of the pairing diagnostics.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticLine {
    /// Milliseconds since the sequence started.
    pub t_ms: u64,
    /// What happened, without personal data.
    pub event: String,
}

/// What `bt_pair` returns.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingResult {
    /// Address of the paired board, `AA:BB:CC:DD:EE:FF` as in `bt_scan`. The
    /// app's board identity (calibration cache), never the HID path.
    pub address: String,
    /// PIN variant that worked, or `None` when an existing pairing was kept.
    pub pin_source: Option<&'static str>,
    /// Authentication attempts made.
    pub auth_attempts: u32,
    /// What happened (J+21 steps WBT-2, MBT-4).
    pub diagnostics: Vec<DiagnosticLine>,
    /// Windows only: the HID path of the paired board, to pass to `transport_open`
    /// (#84). Absent on macOS, where the address is the id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hid_path: Option<String>,
}

impl From<&PairingOutcome> for PairingResult {
    fn from(outcome: &PairingOutcome) -> Self {
        Self {
            address: outcome.board.to_string(),
            pin_source: outcome.pin_source.map(bl_native_bt::PinSource::as_str),
            auth_attempts: outcome.auth_attempts,
            diagnostics: outcome
                .diagnostics
                .iter()
                .map(|entry| DiagnosticLine {
                    t_ms: entry.t_ms,
                    event: entry.event.clone(),
                })
                .collect(),
            hid_path: None,
        }
    }
}

impl PairingResult {
    /// Notes in the diagnostics when more than one board HID device is present:
    /// only one board at a time is supported, and the first one is opened
    /// (#84, J+21 WBT-6).
    #[must_use]
    pub fn noting_hid_candidates(mut self, candidates: usize) -> Self {
        if candidates > 1 {
            let t_ms = self.diagnostics.last().map_or(0, |line| line.t_ms);
            self.diagnostics.push(DiagnosticLine {
                t_ms,
                event: format!(
                    "warning: {candidates} board HID devices present; the first one is used"
                ),
            });
        }
        self
    }
}

/// An event of an open `bt-hid` transport, sent on its `onEvent` channel.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum BtHidEvent {
    /// An input report: report ID, then payload (PRT-21). Its clock is `native`.
    Report {
        /// The report bytes.
        bytes: Vec<u8>,
        /// Microseconds since the app's native time origin.
        t_us: u64,
    },
    /// The link dropped; the TypeScript side reconnects.
    Disconnected {
        /// Why, when known.
        #[serde(skip_serializing_if = "Option::is_none")]
        error: Option<NativeError>,
    },
}

/// What `transport_send` returns.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SendResult {
    /// `WriteFile`, `HidD_SetOutputReport` or `l2cap`.
    pub method: &'static str,
}

/// Where a backend sends events. The Tauri `Channel` in the app, a vector in tests.
pub trait EventSink<T>: Send + Sync + 'static {
    /// Sends one event; a closed UI side is ignored.
    fn emit(&self, event: T);
}

impl<T: Serialize + Clone + Send + Sync + 'static> EventSink<T> for tauri::ipc::Channel<T> {
    fn emit(&self, event: T) {
        let _ = self.send(event);
    }
}

/// An open board, as the registry holds it.
pub trait OpenBoard: Send {
    /// Name for logs and test output.
    fn describe(&self) -> &'static str {
        "bt-hid board"
    }

    /// Sends an output report (report ID, then payload). Returns the method used.
    ///
    /// # Errors
    /// The OS or session error.
    fn send(&mut self, bytes: &[u8]) -> Result<&'static str, NativeError>;

    /// Closes the connection and stops its events.
    fn close(self: Box<Self>);
}

type Registry = HashMap<String, Box<dyn OpenBoard>>;

/// Bluetooth state kept by the app: the time origin, the open boards and the
/// cancel flag of the running pairing.
pub struct BtState {
    origin: Instant,
    open: Mutex<Registry>,
    /// The cancel flag of the latest pairing; each `bt_pair` gets its own (#85).
    pair_cancel: Mutex<Arc<AtomicBool>>,
}

impl Default for BtState {
    fn default() -> Self {
        Self {
            origin: Instant::now(),
            open: Mutex::new(HashMap::new()),
            pair_cancel: Mutex::new(Arc::new(AtomicBool::new(false))),
        }
    }
}

impl std::fmt::Debug for dyn OpenBoard {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.describe())
    }
}

impl BtState {
    /// Starts a pairing and returns its own cancel flag (#85). The pairing
    /// before it, if still running, is cancelled: two sequences never keep
    /// running on the same radio, and a cancel sent just before a retry is
    /// not lost.
    pub fn begin_pairing(&self) -> Arc<AtomicBool> {
        let fresh = Arc::new(AtomicBool::new(false));
        let previous = std::mem::replace(&mut *self.lock_pair_cancel(), Arc::clone(&fresh));
        previous.store(true, Ordering::SeqCst);
        fresh
    }

    /// Asks the latest pairing to stop at its next step. When it has already
    /// ended this has no effect: the next pairing gets a fresh flag.
    pub fn cancel_pairing(&self) {
        self.lock_pair_cancel().store(true, Ordering::SeqCst);
    }

    fn lock_pair_cancel(&self) -> std::sync::MutexGuard<'_, Arc<AtomicBool>> {
        // The guarded value is a plain flag, so a poisoned lock is still usable.
        self.pair_cancel
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// The native time origin, one per app run, shared by every open.
    #[must_use]
    pub fn origin(&self) -> Instant {
        self.origin
    }

    fn lock(
        &self,
        command: &'static str,
    ) -> Result<std::sync::MutexGuard<'_, Registry>, NativeError> {
        self.open
            .lock()
            .map_err(|_| NativeError::invalid(command, "transport registry is poisoned"))
    }

    /// Refuses an id that is already open.
    ///
    /// # Errors
    /// [`NativeError::InvalidArgument`] when `id` is open.
    pub fn ensure_closed(&self, id: &str) -> Result<(), NativeError> {
        if self.lock("transport_open")?.contains_key(id) {
            return Err(NativeError::invalid(
                "transport_open",
                format!("{id} is already open"),
            ));
        }
        Ok(())
    }

    /// Registers an opened board. If `id` was opened meanwhile, the new board is closed.
    ///
    /// # Errors
    /// [`NativeError::InvalidArgument`] when `id` is already open.
    pub fn insert(&self, id: String, board: Box<dyn OpenBoard>) -> Result<(), NativeError> {
        let mut open = self.lock("transport_open")?;
        if open.contains_key(&id) {
            drop(open);
            board.close();
            return Err(NativeError::invalid(
                "transport_open",
                format!("{id} is already open"),
            ));
        }
        open.insert(id, board);
        Ok(())
    }

    /// Sends on an open board.
    ///
    /// # Errors
    /// [`NativeError::InvalidArgument`] for an unknown id, or the board's error.
    pub fn send(&self, id: &str, bytes: &[u8]) -> Result<SendResult, NativeError> {
        let mut open = self.lock("transport_send")?;
        let board = open
            .get_mut(id)
            .ok_or_else(|| NativeError::invalid("transport_send", format!("{id} is not open")))?;
        board.send(bytes).map(|method| SendResult { method })
    }

    /// Closes an open board; an unknown id is a no-op.
    ///
    /// # Errors
    /// Only when the registry is unusable.
    pub fn close(&self, id: &str) -> Result<(), NativeError> {
        let board = self.lock("transport_close")?.remove(id);
        if let Some(board) = board {
            board.close();
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, Ordering};

    use bl_native_bt::{BtAddress, DiagnosticEntry, PinSource};
    use serde_json::json;

    fn to_json(value: &impl Serialize) -> serde_json::Value {
        serde_json::to_value(value).unwrap_or_default()
    }

    struct FakeBoard(Arc<AtomicBool>);

    impl OpenBoard for FakeBoard {
        fn send(&mut self, bytes: &[u8]) -> Result<&'static str, NativeError> {
            if bytes.is_empty() {
                Err(NativeError::invalid("transport_send", "empty"))
            } else {
                Ok("l2cap")
            }
        }

        fn close(self: Box<Self>) {
            self.0.store(true, Ordering::SeqCst);
        }
    }

    #[test]
    fn a_cancel_before_any_pairing_does_not_reach_the_next_one() {
        let state = BtState::default();
        state.cancel_pairing();
        assert!(!state.begin_pairing().load(Ordering::SeqCst));
    }

    #[test]
    fn a_cancel_reaches_the_running_pairing() {
        let state = BtState::default();
        let running = state.begin_pairing();
        state.cancel_pairing();
        assert!(running.load(Ordering::SeqCst));
    }

    #[test]
    fn a_retry_after_a_cancel_keeps_the_old_pairing_cancelled() {
        let state = BtState::default();
        let old = state.begin_pairing();
        state.cancel_pairing();
        let retry = state.begin_pairing();
        assert!(old.load(Ordering::SeqCst));
        assert!(!retry.load(Ordering::SeqCst));
    }

    #[test]
    fn a_new_pairing_cancels_the_one_still_running() {
        let state = BtState::default();
        let old = state.begin_pairing();
        let new = state.begin_pairing();
        assert!(old.load(Ordering::SeqCst));
        assert!(!new.load(Ordering::SeqCst));
        state.cancel_pairing();
        assert!(new.load(Ordering::SeqCst));
    }

    #[test]
    fn scan_result_classifies_by_name() {
        let found = FoundDevice {
            address: BtAddress([0, 0x1E, 0x35, 1, 2, 3]),
            name: "Nintendo RVL-WBC-01".into(),
            connected: false,
            remembered: true,
            authenticated: false,
        };
        assert_eq!(
            to_json(&BtDevice::from(&found)),
            json!({"address": "00:1E:35:01:02:03", "name": "Nintendo RVL-WBC-01", "kind": "board", "paired": true})
        );
        assert_eq!(
            BtDevice::new(String::new(), "Nintendo RVL-CNT-01".into(), false).kind,
            "wiiRemote"
        );
        assert_eq!(
            BtDevice::new(String::new(), "Phone".into(), false).kind,
            "other"
        );
    }

    #[test]
    fn pairing_steps_serialise_as_the_interface() {
        let step = PairingStepEvent::from(&PairingStep::Authenticating {
            pin_source: PinSource::HostAddressReversed,
            attempt: 2,
        });
        assert_eq!(
            to_json(&step),
            json!({"step": "authenticating", "pinSource": "host-address-reversed", "attempt": 2})
        );
        assert_eq!(
            to_json(&PairingStepEvent::from(&PairingStep::Scanning { round: 1 })),
            json!({"step": "scanning", "round": 1})
        );
        assert_eq!(
            to_json(&PairingStepEvent::EnablingHidService),
            json!({"step": "enablingHidService"})
        );
    }

    #[test]
    fn pairing_result_serialises_as_the_interface() {
        let outcome = PairingOutcome {
            board: BtAddress([0; 6]),
            pin_source: Some(PinSource::BoardAddressReversed),
            auth_attempts: 3,
            diagnostics: vec![DiagnosticEntry {
                t_ms: 12,
                event: "start".into(),
            }],
        };
        assert_eq!(
            to_json(&PairingResult::from(&outcome)),
            json!({"address": "00:00:00:00:00:00", "pinSource": "board-address-reversed", "authAttempts": 3, "diagnostics": [{"tMs": 12, "event": "start"}]})
        );
        let with_path = PairingResult {
            hid_path: Some(r"\\?\hid#board".into()),
            ..PairingResult::from(&outcome)
        };
        assert_eq!(to_json(&with_path)["hidPath"], json!(r"\\?\hid#board"));
    }

    #[test]
    fn several_board_hid_devices_leave_a_warning() {
        let outcome = PairingOutcome {
            board: BtAddress([0x00, 0x1E, 0x35, 0x01, 0x02, 0x03]),
            pin_source: None,
            auth_attempts: 0,
            diagnostics: vec![DiagnosticEntry {
                t_ms: 40,
                event: "paired".into(),
            }],
        };
        let one = PairingResult::from(&outcome).noting_hid_candidates(1);
        assert_eq!(one.diagnostics.len(), 1);
        assert_eq!(one.address, "00:1E:35:01:02:03");
        let two = PairingResult::from(&outcome).noting_hid_candidates(2);
        assert_eq!(two.diagnostics.len(), 2);
        assert_eq!(two.diagnostics[1].t_ms, 40);
        assert!(
            two.diagnostics[1]
                .event
                .starts_with("warning: 2 board HID devices")
        );
    }

    #[test]
    fn scan_result_carries_the_hid_path_only_when_known() {
        let mut device = BtDevice::new(
            "00:1E:35:01:02:03".into(),
            "Nintendo RVL-WBC-01".into(),
            true,
        );
        assert!(to_json(&device).get("hidPath").is_none());
        device.hid_path = Some("path-1".into());
        assert_eq!(to_json(&device)["hidPath"], json!("path-1"));
    }

    #[test]
    fn hid_events_serialise_as_the_interface() {
        assert_eq!(
            to_json(&BtHidEvent::Report {
                bytes: vec![0x32, 0x00],
                t_us: 7
            }),
            json!({"type": "report", "bytes": [0x32, 0x00], "tUs": 7})
        );
        assert_eq!(
            to_json(&BtHidEvent::Disconnected { error: None }),
            json!({"type": "disconnected"})
        );
        assert_eq!(
            to_json(&SendResult { method: "l2cap" }),
            json!({"method": "l2cap"})
        );
    }

    #[test]
    fn registry_opens_sends_and_closes() -> Result<(), NativeError> {
        let state = BtState::default();
        let closed = Arc::new(AtomicBool::new(false));
        state.ensure_closed("a")?;
        state.insert("a".into(), Box::new(FakeBoard(closed.clone())))?;
        assert!(state.ensure_closed("a").is_err());
        assert_eq!(
            state.send("a", &[0x15, 0x00])?,
            SendResult { method: "l2cap" }
        );
        assert!(state.send("b", &[0x15]).is_err());
        state.close("a")?;
        assert!(closed.load(Ordering::SeqCst));
        state.close("a")?;
        assert!(state.send("a", &[0x15]).is_err());
        Ok(())
    }

    #[test]
    fn registry_closes_a_duplicate_open() -> Result<(), NativeError> {
        let state = BtState::default();
        state.insert(
            "a".into(),
            Box::new(FakeBoard(Arc::new(AtomicBool::new(false)))),
        )?;
        let second = Arc::new(AtomicBool::new(false));
        assert!(
            state
                .insert("a".into(), Box::new(FakeBoard(second.clone())))
                .is_err()
        );
        assert!(second.load(Ordering::SeqCst));
        Ok(())
    }
}
