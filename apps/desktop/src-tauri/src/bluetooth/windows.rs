//! Windows backend: Win32 pairing (`bl_native_bt::Pairer`, #18) and the HID device
//! through `bl-native-hid`. The `macosBluetoothDirect` setting does not apply here.

use std::sync::atomic::AtomicBool;
use std::time::Instant;

use bl_native_bt::windows::Win32Bluetooth;
use bl_native_bt::{BluetoothApi, HidProbe, Pairer, PairingConfig, SystemClock};
use bl_native_hid::{HidBackend, HidapiBackend};

use super::hid_link::{hid_error, open_link};
use super::{BtDevice, BtHidEvent, EventSink, OpenBoard, PairingResult, PairingStepEvent};
use crate::error::NativeError;

/// `bt_scan` on Windows: one inquiry on the first radio.
///
/// # Errors
/// The `bluetooth` error of the failed Win32 call.
pub fn scan(_macos_direct: bool) -> Result<Vec<BtDevice>, NativeError> {
    let mut radio =
        Win32Bluetooth::open_first_radio().map_err(|e| NativeError::from_os("bt_scan", &e))?;
    let found = radio
        .scan(PairingConfig::default().inquiry)
        .map_err(|e| NativeError::from_os("bt_scan", &e))?;
    Ok(found.iter().map(BtDevice::from).collect())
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
    Ok(PairingResult::from(&outcome))
}

/// `transport_open` `bt-hid` on Windows: opens the HID path given as `id`.
/// Reads and sends use separate handles (#82, see `hid_link`).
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
    let link = open_link(&mut backend, id, origin, on_event)?;
    Ok(Box::new(link))
}
