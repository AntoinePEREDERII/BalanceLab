//! Windows backend: Win32 pairing (`bl_native_bt::Pairer`, #18) and the HID device
//! through `bl-native-hid`. The `macosBluetoothDirect` setting does not apply here.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Instant;

use bl_native_bt::windows::Win32Bluetooth;
use bl_native_bt::{BluetoothApi, HidProbe, Pairer, PairingConfig, Remedy, SystemClock};
use bl_native_hid::{
    BoardDevice, HidBackend, HidError, HidapiBackend, OutputPolicy, StdClock, board_path,
};

use super::{BtDevice, BtHidEvent, EventSink, OpenBoard, PairingResult, PairingStepEvent};
use crate::error::NativeError;

/// Read timeout of the HID reader thread, so that a close is seen quickly.
const READ_TIMEOUT_MS: i32 = 20;

fn hid_error(command: &'static str, error: &HidError) -> NativeError {
    let remedy = match error {
        HidError::Init(_) => Remedy::UseLink,
        HidError::Open(_) => Remedy::RetryWithSync,
        HidError::Read(_) | HidError::Write { .. } => Remedy::Reconnect,
        HidError::EmptyReport => {
            return NativeError::invalid(command, error.to_string());
        }
    };
    NativeError::bluetooth(command, remedy, error.to_string())
}

/// The board HID devices present now (#84): the path to open, if any, and how
/// many board candidates were listed.
fn present_board_path() -> (Option<String>, usize) {
    let Some(boards) = HidapiBackend::new()
        .ok()
        .and_then(|mut backend| backend.list_boards().ok())
    else {
        return (None, 0);
    };
    let candidates = boards.iter().filter(|d| d.kind.is_candidate()).count();
    (board_path(&boards).map(str::to_owned), candidates)
}

/// `bt_scan` on Windows: one inquiry on the first radio. A paired board whose HID
/// device is present carries its `hidPath`, so it can be opened without pairing
/// again (WBT-6). One board at a time is supported.
///
/// # Errors
/// The `bluetooth` error of the failed Win32 call.
pub fn scan(_macos_direct: bool) -> Result<Vec<BtDevice>, NativeError> {
    let mut radio =
        Win32Bluetooth::open_first_radio().map_err(|e| NativeError::from_os("bt_scan", &e))?;
    let found = radio
        .scan(PairingConfig::default().inquiry)
        .map_err(|e| NativeError::from_os("bt_scan", &e))?;
    let mut devices: Vec<BtDevice> = found.iter().map(BtDevice::from).collect();
    if devices.iter().any(|d| d.kind == "board" && d.paired) {
        let (path, _) = present_board_path();
        for device in devices.iter_mut().filter(|d| d.kind == "board" && d.paired) {
            device.hid_path.clone_from(&path);
        }
    }
    Ok(devices)
}

/// Tells the pairing sequence when the board's HID device exists.
struct HidPresence(Option<HidapiBackend>);

impl HidProbe for HidPresence {
    fn hid_device_present(&mut self) -> bool {
        self.0.as_mut().is_some_and(|backend| {
            backend
                .list_boards()
                .is_ok_and(|boards| boards.iter().any(|board| board.kind.is_candidate()))
        })
    }
}

/// `bt_pair` on Windows: the whole `Pairer` sequence (#18). The address argument is
/// not used: the sequence pairs the first board that answers the scan.
///
/// # Errors
/// The `bluetooth` error with `failure` and `advice`.
pub fn pair(
    _address: &str,
    _macos_direct: bool,
    on_step: &impl EventSink<PairingStepEvent>,
) -> Result<PairingResult, NativeError> {
    let mut radio =
        Win32Bluetooth::open_first_radio().map_err(|e| NativeError::from_os("bt_pair", &e))?;
    let mut probe = HidPresence(HidapiBackend::new().ok());
    let cancel = AtomicBool::new(false);
    let pairer = Pairer::new(PairingConfig::default(), SystemClock::new());
    let outcome = pairer
        .run(&mut radio, &mut probe, &cancel, &mut |step| {
            on_step.emit(PairingStepEvent::from(step));
        })
        .map_err(|e| NativeError::from_pairing("bt_pair", &e))?;
    // The sequence ends once a board candidate is listed, so the path is there.
    let (hid_path, candidates) = present_board_path();
    Ok(PairingResult {
        hid_path,
        ..PairingResult::from(&outcome)
    }
    .noting_hid_candidates(candidates))
}

type Device = BoardDevice<<HidapiBackend as HidBackend>::Handle, StdClock>;

struct WindowsBoard {
    device: Arc<Mutex<Device>>,
    stop: Arc<AtomicBool>,
    reader: Option<JoinHandle<()>>,
}

impl OpenBoard for WindowsBoard {
    fn send(&mut self, bytes: &[u8]) -> Result<&'static str, NativeError> {
        let mut device = self
            .device
            .lock()
            .map_err(|_| NativeError::invalid("transport_send", "device lock is poisoned"))?;
        device
            .send(bytes)
            .map(bl_native_hid::OutputMethod::as_str)
            .map_err(|e| hid_error("transport_send", &e))
    }

    fn close(mut self: Box<Self>) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(reader) = self.reader.take() {
            let _ = reader.join();
        }
    }
}

/// `transport_open` `bt-hid` on Windows: opens the HID path given as `id`.
///
/// # Errors
/// The `bluetooth` error from the HID layer.
pub fn open(
    id: &str,
    _macos_direct: bool,
    origin: Instant,
    on_event: impl EventSink<BtHidEvent>,
) -> Result<Box<dyn OpenBoard>, NativeError> {
    let mut backend = HidapiBackend::new().map_err(|e| hid_error("transport_open", &e))?;
    let handle = backend
        .open(id)
        .map_err(|e| hid_error("transport_open", &e))?;
    let device = Arc::new(Mutex::new(BoardDevice::new(
        handle,
        StdClock::with_origin(origin),
        OutputPolicy::default(),
    )));
    let stop = Arc::new(AtomicBool::new(false));
    let (reader_device, reader_stop) = (device.clone(), stop.clone());
    let reader = thread::Builder::new()
        .name("bl-windows-hid".into())
        .spawn(move || {
            while !reader_stop.load(Ordering::SeqCst) {
                let read = match reader_device.lock() {
                    Ok(mut device) => device.read(READ_TIMEOUT_MS),
                    Err(_) => break,
                };
                match read {
                    Ok(Some(report)) => on_event.emit(BtHidEvent::Report {
                        bytes: report.bytes,
                        t_us: report.t_us,
                    }),
                    Ok(None) => {}
                    Err(error) => {
                        on_event.emit(BtHidEvent::Disconnected {
                            error: Some(hid_error("transport_open", &error)),
                        });
                        break;
                    }
                }
                // Let `send` take the lock between reads.
                thread::yield_now();
            }
        })
        .map_err(|_| NativeError::invalid("transport_open", "cannot start the reader thread"))?;
    Ok(Box::new(WindowsBoard {
        device,
        stop,
        reader: Some(reader),
    }))
}
