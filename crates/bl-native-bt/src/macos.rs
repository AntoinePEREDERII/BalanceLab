//! Experimental macOS Bluetooth direct path through `IOBluetooth` (issue #19, ADR-0005).
//!
//! **Status: spike, off by default, untested on hardware until 2027-01-06 (J+21, MBT
//! steps).** Every entry point first checks [`MacosBtSettings::ensure_enabled`], so
//! nothing here touches the Bluetooth stack unless the user turned the option on.
//!
//! Steps, as in spec §7.3:
//! 1. [`scan`]: `IOBluetooth` inquiry plus the already-paired devices, filtered on the
//!    board name (PRT-02).
//! 2. [`pair`]: `IOBluetoothDevicePair`, answering the PIN request with the binary PIN
//!    of PRT-14. ADR-0005 explains why this is expected to time out on macOS 27.
//! 3. [`open`]: baseband connection, then L2CAP channels on PSM `0x11` and `0x13`
//!    (PRT-21), on a dedicated thread that runs its own run loop. Input packets are
//!    stripped of `0xA1` and passed on as [`RawReport`]s.
//!
//! `IOBluetooth` calls its delegates on the run loop of the thread that started the
//! operation, so every blocking function here pumps the current thread's run loop.
//! Call them from a worker thread, never from the UI thread.

use std::sync::mpsc::{self, Receiver, RecvTimeoutError, Sender};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject, NSObjectProtocol};
use objc2::{AllocAnyThread, DefinedClass, define_class, msg_send};
use objc2_foundation::{NSArray, NSDate, NSRunLoop, NSString};
use objc2_io_bluetooth::{
    BluetoothPINCode, IOBluetoothDevice, IOBluetoothDeviceInquiry,
    IOBluetoothDeviceInquiryDelegate, IOBluetoothDevicePair, IOBluetoothDevicePairDelegate,
    IOBluetoothHostController, IOBluetoothL2CAPChannel, IOBluetoothL2CAPChannelDelegate,
};

use crate::direct::{
    DirectError, MacosBtSettings, PSM_CONTROL, PSM_INTERRUPT, RawReport, SessionClock,
    frame_output, is_board_name,
};
use crate::{BtAddress, pairing_pin};

/// `kIOReturnSuccess`.
const IO_RETURN_SUCCESS: i32 = 0;
/// `kIOReturnNotPermitted` (`0xE00002E2`), returned when TCC denies Bluetooth access.
#[allow(clippy::cast_possible_wrap)]
const IO_RETURN_NOT_PERMITTED: i32 = 0xE000_02E2_u32 as i32;
/// How long one run-loop pump lasts.
const PUMP: Duration = Duration::from_millis(5);
/// Bluetooth inquiry unit (1.28 s), used to turn seconds into an inquiry length.
const INQUIRY_UNIT_MS: u32 = 1280;

/// A board seen by [`scan`].
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FoundBoard {
    /// The board's address.
    pub address: BtAddress,
    /// Its Bluetooth name (PRT-02).
    pub name: String,
    /// macOS already has a pairing record for it.
    pub paired: bool,
}

/// What a session reports to its owner.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SessionEvent {
    /// An input report from the interrupt channel.
    Report(RawReport),
    /// A channel closed; the session is over (spec §11, "connection lost").
    Closed {
        /// The PSM of the channel that closed first.
        psm: u16,
    },
}

/// Runs the current thread's run loop for `duration`, so `IOBluetooth` can call delegates.
fn pump(duration: Duration) {
    let date = NSDate::dateWithTimeIntervalSinceNow(duration.as_secs_f64());
    NSRunLoop::currentRunLoop().runUntilDate(&date);
}

/// Maps an `IOBluetooth` status to `Ok` or to the error built by `make`.
fn check(code: i32, make: impl FnOnce(i32) -> DirectError) -> Result<(), DirectError> {
    match code {
        IO_RETURN_SUCCESS => Ok(()),
        IO_RETURN_NOT_PERMITTED => Err(DirectError::PermissionDenied),
        other => Err(make(other)),
    }
}

/// The local controller's address, or [`DirectError::BluetoothOff`].
fn host_address() -> Result<BtAddress, DirectError> {
    // SAFETY: class methods without arguments; a nil result is handled.
    let text = unsafe { IOBluetoothHostController::defaultController() }
        // SAFETY: getter on the live controller returned above; nil is handled.
        .and_then(|controller| unsafe { controller.addressAsString() })
        .ok_or(DirectError::BluetoothOff)?;
    Ok(text.to_string().parse::<BtAddress>()?)
}

/// Reads one `IOBluetoothDevice` into a [`FoundBoard`] when its name is the board's.
fn as_board(device: &IOBluetoothDevice) -> Option<FoundBoard> {
    // SAFETY: plain property getters on a live device object.
    let name = unsafe { device.name() }.to_string();
    if !is_board_name(&name) {
        return None;
    }
    // SAFETY: getter on the same live device object; nil is handled by `?`.
    let address = unsafe { device.addressString() }?;
    Some(FoundBoard {
        address: address.to_string().parse().ok()?,
        name,
        // SAFETY: getter on the same live device object, returning a plain BOOL.
        paired: unsafe { device.isPaired() },
    })
}

/// Reads the boards out of an `NSArray` of `IOBluetoothDevice`.
fn boards_in(array: Option<Retained<NSArray>>, found: &mut Vec<FoundBoard>) {
    let Some(array) = array else { return };
    for object in &array {
        let Some(device) = object.downcast_ref::<IOBluetoothDevice>() else {
            continue;
        };
        if let Some(board) = as_board(device)
            && !found.iter().any(|known| known.address == board.address)
        {
            found.push(board);
        }
    }
}

/// Looks up a device by address.
fn device_at(address: BtAddress) -> Result<Retained<IOBluetoothDevice>, DirectError> {
    let text = NSString::from_str(&address.to_string());
    // SAFETY: class method taking a valid NSString; nil is handled.
    unsafe { IOBluetoothDevice::deviceWithAddressString(Some(&text)) }
        .ok_or_else(|| DirectError::NotFound(address.to_string()))
}

// ---------------------------------------------------------------------------------
// Scan
// ---------------------------------------------------------------------------------

/// Instance variables of the inquiry delegate.
#[derive(Default)]
struct InquiryState {
    /// Status passed to `deviceInquiryComplete:error:aborted:`, once called.
    done: std::cell::Cell<Option<i32>>,
}

define_class!(
    // SAFETY: NSObject has no subclassing requirements; no Drop impl.
    #[unsafe(super(NSObject))]
    #[name = "BLInquiryDelegate"]
    #[ivars = InquiryState]
    struct InquiryDelegate;

    unsafe impl NSObjectProtocol for InquiryDelegate {}

    unsafe impl IOBluetoothDeviceInquiryDelegate for InquiryDelegate {
        #[unsafe(method(deviceInquiryComplete:error:aborted:))]
        fn inquiry_complete(
            &self,
            _sender: Option<&IOBluetoothDeviceInquiry>,
            error: i32,
            _aborted: bool,
        ) {
            self.ivars().done.set(Some(error));
        }
    }
);

impl InquiryDelegate {
    fn new() -> Retained<Self> {
        let this = Self::alloc().set_ivars(InquiryState::default());
        // SAFETY: NSObject's designated initialiser.
        unsafe { msg_send![super(this), init] }
    }
}

/// Finds boards: those macOS already paired, then those answering an inquiry.
///
/// Press the board's SYNC button before or during the scan.
///
/// # Errors
///
/// [`DirectError::Disabled`] when the setting is off, [`DirectError::PermissionDenied`] when
/// TCC refuses, [`DirectError::Inquiry`] when the inquiry fails.
pub fn scan(settings: &MacosBtSettings) -> Result<Vec<FoundBoard>, DirectError> {
    settings.ensure_enabled()?;
    let mut found = Vec::new();
    // SAFETY: class method without arguments.
    boards_in(unsafe { IOBluetoothDevice::pairedDevices() }, &mut found);

    let delegate = InquiryDelegate::new();
    let delegate_object: &AnyObject = &delegate;
    // SAFETY: the delegate outlives the inquiry: both live until the end of this function,
    // and the inquiry is stopped before returning.
    let inquiry = unsafe { IOBluetoothDeviceInquiry::inquiryWithDelegate(Some(delegate_object)) }
        .ok_or(DirectError::Inquiry(-1))?;
    let units = u32::from(settings.inquiry_seconds) * 1000 / INQUIRY_UNIT_MS;
    let length = u8::try_from(units.clamp(1, 48)).unwrap_or(8);
    // SAFETY: setters and start on a live inquiry object.
    unsafe {
        inquiry.setInquiryLength(length);
        inquiry.setUpdateNewDeviceNames(true);
        check(inquiry.start(), DirectError::Inquiry)?;
    }

    // Names are fetched after the inquiry proper, so allow twice its length.
    let deadline =
        Instant::now() + Duration::from_secs(u64::from(settings.inquiry_seconds) * 2 + 5);
    while delegate.ivars().done.get().is_none() && Instant::now() < deadline {
        pump(PUMP * 20);
    }
    // SAFETY: stopping a live inquiry; harmless when it already completed.
    let _ = unsafe { inquiry.stop() };
    if let Some(code) = delegate.ivars().done.get() {
        check(code, DirectError::Inquiry)?;
    }
    // SAFETY: getter on a live inquiry object.
    boards_in(unsafe { inquiry.foundDevices() }, &mut found);
    Ok(found)
}

// ---------------------------------------------------------------------------------
// Pairing
// ---------------------------------------------------------------------------------

/// Instance variables of the pairing delegate.
struct PairState {
    /// The 6-byte PIN of PRT-14.
    pin: [u8; 6],
    /// macOS asked for the PIN (it does not on macOS 27, see ADR-0005).
    pin_requested: std::cell::Cell<bool>,
    /// Status passed to `devicePairingFinished:error:`, once called.
    done: std::cell::Cell<Option<i32>>,
}

define_class!(
    // SAFETY: NSObject has no subclassing requirements; no Drop impl.
    #[unsafe(super(NSObject))]
    #[name = "BLPairDelegate"]
    #[ivars = PairState]
    struct PairDelegate;

    unsafe impl NSObjectProtocol for PairDelegate {}

    unsafe impl IOBluetoothDevicePairDelegate for PairDelegate {
        #[unsafe(method(devicePairingPINCodeRequest:))]
        fn pin_request(&self, sender: Option<&AnyObject>) {
            self.ivars().pin_requested.set(true);
            let Some(pair) = sender.and_then(AnyObject::downcast_ref::<IOBluetoothDevicePair>)
            else {
                return;
            };
            let mut code = BluetoothPINCode { data: [0; 16] };
            code.data[..6].copy_from_slice(&self.ivars().pin);
            // SAFETY: `code` is a valid BluetoothPINCode for the duration of the call,
            // and 6 bytes of it are meaningful (PRT-14).
            unsafe { pair.replyPINCode_PINCode(6, &raw mut code) };
        }

        #[unsafe(method(devicePairingFinished:error:))]
        fn pairing_finished(&self, _sender: Option<&AnyObject>, error: i32) {
            self.ivars().done.set(Some(error));
        }
    }
);

impl PairDelegate {
    fn new(pin: [u8; 6]) -> Retained<Self> {
        let this = Self::alloc().set_ivars(PairState {
            pin,
            pin_requested: std::cell::Cell::new(false),
            done: std::cell::Cell::new(None),
        });
        // SAFETY: NSObject's designated initialiser.
        unsafe { msg_send![super(this), init] }
    }
}

/// Pairs with a board, answering the PIN request with the PIN of PRT-14.
///
/// Press the board's SYNC button first. Returns at once when macOS already paired it.
///
/// # Errors
///
/// [`DirectError::Disabled`], [`DirectError::BluetoothOff`], [`DirectError::NotFound`],
/// [`DirectError::Pairing`] with the OS status, or [`DirectError::PairingTimeout`] when macOS
/// never finishes (expected on macOS 27, ADR-0005); it says whether the PIN was asked.
pub fn pair(settings: &MacosBtSettings, address: BtAddress) -> Result<(), DirectError> {
    settings.ensure_enabled()?;
    let device = device_at(address)?;
    // SAFETY: getter on a live device object.
    if unsafe { device.isPaired() } {
        return Ok(());
    }
    let pin = pairing_pin(settings.pin_source, host_address()?, address);
    let delegate = PairDelegate::new(pin);
    let delegate_object: &AnyObject = &delegate;
    // SAFETY: the delegate outlives the pairing object: both live until the end of this
    // function, and the pairing is stopped before returning.
    let pairing = unsafe { IOBluetoothDevicePair::pairWithDevice(Some(&device)) }
        .ok_or_else(|| DirectError::NotFound(address.to_string()))?;
    // SAFETY: setter and start on the live pairing object; the delegate lives until the
    // end of this function, after `stop`.
    unsafe {
        pairing.setDelegate(Some(delegate_object));
        check(pairing.start(), DirectError::Pairing)?;
    }

    let deadline =
        Instant::now() + Duration::from_secs(u64::from(settings.pairing_timeout_seconds));
    while delegate.ivars().done.get().is_none() && Instant::now() < deadline {
        pump(PUMP * 20);
    }
    // SAFETY: stopping a live pairing object; harmless when it already finished.
    unsafe { pairing.stop() };
    match delegate.ivars().done.get() {
        Some(code) => check(code, DirectError::Pairing),
        None => Err(DirectError::PairingTimeout {
            pin_requested: delegate.ivars().pin_requested.get(),
        }),
    }
}

// ---------------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------------

/// Instance variables of an L2CAP channel delegate.
struct ChannelState {
    /// PSM this delegate listens to.
    psm: u16,
    /// Where reports and the close event go.
    events: Sender<SessionEvent>,
    /// Timestamps reports.
    clock: SessionClock,
    /// Set when the channel closed.
    closed: std::cell::Cell<bool>,
}

define_class!(
    // SAFETY: NSObject has no subclassing requirements; no Drop impl.
    #[unsafe(super(NSObject))]
    #[name = "BLL2CAPDelegate"]
    #[ivars = ChannelState]
    struct ChannelDelegate;

    unsafe impl NSObjectProtocol for ChannelDelegate {}

    unsafe impl IOBluetoothL2CAPChannelDelegate for ChannelDelegate {
        #[unsafe(method(l2capChannelData:data:length:))]
        fn data(
            &self,
            _channel: Option<&IOBluetoothL2CAPChannel>,
            data: *mut std::ffi::c_void,
            length: usize,
        ) {
            let state = self.ivars();
            // Only the interrupt channel carries input reports (PRT-21). Handshakes on
            // the control channel are ignored.
            if state.psm != PSM_INTERRUPT || data.is_null() || length == 0 {
                return;
            }
            // SAFETY: IOBluetooth guarantees `data` points to `length` readable bytes for
            // the duration of this callback; they are copied before returning.
            let packet = unsafe { std::slice::from_raw_parts(data.cast::<u8>(), length) };
            // A packet without the 0xA1 header is not an input report; drop it.
            if let Ok(report) = state.clock.report(packet) {
                let _ = state.events.send(SessionEvent::Report(report));
            }
        }

        #[unsafe(method(l2capChannelClosed:))]
        fn closed(&self, _channel: Option<&IOBluetoothL2CAPChannel>) {
            let state = self.ivars();
            if !state.closed.replace(true) {
                let _ = state.events.send(SessionEvent::Closed { psm: state.psm });
            }
        }
    }
);

impl ChannelDelegate {
    fn new(psm: u16, events: Sender<SessionEvent>, clock: SessionClock) -> Retained<Self> {
        let this = Self::alloc().set_ivars(ChannelState {
            psm,
            events,
            clock,
            closed: std::cell::Cell::new(false),
        });
        // SAFETY: NSObject's designated initialiser.
        unsafe { msg_send![super(this), init] }
    }
}

/// One open L2CAP channel and its delegate, kept alive together.
struct Channel {
    channel: Retained<IOBluetoothL2CAPChannel>,
    _delegate: Retained<ChannelDelegate>,
}

/// Opens one L2CAP channel synchronously.
fn open_channel(
    device: &IOBluetoothDevice,
    psm: u16,
    events: &Sender<SessionEvent>,
    clock: SessionClock,
) -> Result<Channel, DirectError> {
    let delegate = ChannelDelegate::new(psm, events.clone(), clock);
    let delegate_object: &AnyObject = &delegate;
    let mut channel = None;
    // SAFETY: `channel` is a valid out-pointer; the delegate is kept alive in `Channel`
    // for as long as the channel is open.
    let code = unsafe {
        device.openL2CAPChannelSync_withPSM_delegate(Some(&mut channel), psm, Some(delegate_object))
    };
    check(code, |code| DirectError::ChannelOpen { psm, code })?;
    let channel = channel.ok_or(DirectError::ChannelOpen { psm, code: -1 })?;
    Ok(Channel {
        channel,
        _delegate: delegate,
    })
}

/// Requests sent from a [`SessionHandle`] to its thread.
enum Command {
    Send(Vec<u8>, Sender<Result<(), DirectError>>),
    Close,
}

/// A connection running on its own thread. Dropping it closes the connection.
pub struct SessionHandle {
    commands: Sender<Command>,
    thread: Option<JoinHandle<()>>,
}

impl SessionHandle {
    /// Sends an output report (report ID, then payload) on the interrupt channel.
    ///
    /// # Errors
    ///
    /// [`DirectError::Framing`] for an empty report, [`DirectError::Write`] when the OS refuses,
    /// [`DirectError::ConnectionLost`] when the session is over.
    pub fn send(&self, report: &[u8]) -> Result<(), DirectError> {
        let (reply, answer) = mpsc::channel();
        self.commands
            .send(Command::Send(report.to_vec(), reply))
            .map_err(|_| DirectError::ConnectionLost)?;
        answer.recv().map_err(|_| DirectError::ConnectionLost)?
    }

    /// Closes both channels and the baseband connection, and waits for the thread.
    pub fn close(mut self) {
        self.shutdown();
    }

    fn shutdown(&mut self) {
        let _ = self.commands.send(Command::Close);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

impl Drop for SessionHandle {
    fn drop(&mut self) {
        self.shutdown();
    }
}

/// The open connection, owned by the session thread.
struct Connection {
    device: Retained<IOBluetoothDevice>,
    control: Channel,
    interrupt: Channel,
}

impl Connection {
    fn open(
        address: BtAddress,
        clock: SessionClock,
        events: &Sender<SessionEvent>,
    ) -> Result<Self, DirectError> {
        let device = device_at(address)?;
        // SAFETY: synchronous connect on a live device object.
        check(unsafe { device.openConnection() }, DirectError::Connect)?;
        // PRT-14: the interrupt channel is opened only after the control channel, once
        // the link is authenticated.
        let control = open_channel(&device, PSM_CONTROL, events, clock)?;
        let interrupt = match open_channel(&device, PSM_INTERRUPT, events, clock) {
            Ok(channel) => channel,
            Err(error) => {
                // SAFETY: closing what was opened above.
                unsafe {
                    let _ = control.channel.closeChannel();
                    let _ = device.closeConnection();
                }
                return Err(error);
            }
        };
        Ok(Self {
            device,
            control,
            interrupt,
        })
    }

    fn write(&self, report: &[u8]) -> Result<(), DirectError> {
        let mut packet = frame_output(report)?;
        let length = u16::try_from(packet.len())
            .map_err(|_| DirectError::Framing("output report too long".into()))?;
        // SAFETY: `packet` holds `length` bytes and outlives the synchronous write.
        let code = unsafe {
            self.interrupt
                .channel
                .writeSync_length(packet.as_mut_ptr().cast(), length)
        };
        check(code, DirectError::Write)
    }

    fn close(&self) {
        // SAFETY: closing live channels and connection; errors are irrelevant on close.
        unsafe {
            let _ = self.interrupt.channel.closeChannel();
            let _ = self.control.channel.closeChannel();
            let _ = self.device.closeConnection();
        }
    }
}

/// Runs the session: pumps the run loop so delegates fire, and serves commands.
fn run(connection: &Connection, commands: &Receiver<Command>) {
    loop {
        pump(PUMP);
        match commands.recv_timeout(Duration::ZERO) {
            Ok(Command::Send(report, reply)) => {
                let _ = reply.send(connection.write(&report));
            }
            Ok(Command::Close) | Err(RecvTimeoutError::Disconnected) => break,
            Err(RecvTimeoutError::Timeout) => {}
        }
    }
    connection.close();
}

/// Connects to a paired board and starts streaming its input reports into `events`.
///
/// The connection lives on its own thread with its own run loop. After the board is
/// connected, the TypeScript driver initialises it as on every other path (PRT-32).
///
/// # Errors
///
/// [`DirectError::Disabled`], [`DirectError::NotFound`], [`DirectError::Connect`],
/// [`DirectError::ChannelOpen`] or [`DirectError::PermissionDenied`].
pub fn open(
    settings: &MacosBtSettings,
    address: BtAddress,
    clock: SessionClock,
    events: Sender<SessionEvent>,
) -> Result<SessionHandle, DirectError> {
    settings.ensure_enabled()?;
    let (commands, inbox) = mpsc::channel();
    let (opened, opening) = mpsc::channel();
    let thread = thread::Builder::new()
        .name("bl-macos-bt".into())
        .spawn(move || match Connection::open(address, clock, &events) {
            Ok(connection) => {
                let _ = opened.send(Ok(()));
                run(&connection, &inbox);
            }
            Err(error) => {
                let _ = opened.send(Err(error));
            }
        })
        .map_err(|_| DirectError::Connect(-1))?;
    let mut handle = SessionHandle {
        commands,
        thread: Some(thread),
    };
    match opening.recv() {
        Ok(Ok(())) => Ok(handle),
        Ok(Err(error)) => {
            handle.shutdown();
            Err(error)
        }
        Err(_) => {
            handle.shutdown();
            Err(DirectError::ConnectionLost)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // These tests never reach IOBluetooth: the setting is off, which is the point.

    #[test]
    fn scan_refuses_when_setting_is_off() {
        assert_eq!(
            scan(&MacosBtSettings::default()),
            Err(DirectError::Disabled)
        );
    }

    #[test]
    fn pair_refuses_when_setting_is_off() {
        let address = BtAddress([0, 0x1E, 0x35, 1, 2, 3]);
        assert_eq!(
            pair(&MacosBtSettings::default(), address),
            Err(DirectError::Disabled)
        );
    }

    #[test]
    fn open_refuses_when_setting_is_off() {
        let (events, _inbox) = mpsc::channel();
        let address = BtAddress([0, 0x1E, 0x35, 1, 2, 3]);
        assert!(matches!(
            open(
                &MacosBtSettings::default(),
                address,
                SessionClock::start(),
                events
            ),
            Err(DirectError::Disabled)
        ));
    }

    #[test]
    fn not_permitted_maps_to_permission_denied() {
        assert_eq!(
            check(IO_RETURN_NOT_PERMITTED, DirectError::Inquiry),
            Err(DirectError::PermissionDenied)
        );
        assert_eq!(check(0, DirectError::Inquiry), Ok(()));
        assert_eq!(check(5, DirectError::Inquiry), Err(DirectError::Inquiry(5)));
    }
}
