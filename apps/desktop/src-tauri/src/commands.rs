//! Tauri commands of spec §6.5. The Bluetooth direct ones (`bt_scan`, `bt_pair`,
//! `transport_*` with kind `bt-hid`) follow the interface fixed on issue #57. The
//! `transport_*` commands with kind `link-serial` open the Link's serial port and move
//! raw bytes (issue #15). The others return `NativeError::NotImplemented` until their
//! thread implements them.
//!
//! # Errors
//!
//! Every command returns [`NativeError`]; see `error.rs`.

#![allow(
    clippy::missing_errors_doc,
    reason = "the module documents the one error type of every command"
)]
#![allow(
    clippy::needless_pass_by_value,
    reason = "Tauri deserialises command arguments into owned values"
)]

use std::sync::atomic::AtomicBool;

use serde::Serialize;
use tauri::State;
use tauri::ipc::Channel;

use crate::bluetooth::{
    BtDevice, BtHidEvent, BtState, PairingResult, PairingStepEvent, SendResult,
};
use crate::error::NativeError;
use crate::serial::{LINK_SERIAL, SerialEvent, SerialState, TransportEntry};

type CommandResult<T> = Result<T, NativeError>;

/// Lists the serial ports for the Link, known USB-to-UART bridges first. Boards for
/// Bluetooth direct come from `bt_scan`.
#[tauri::command(async)]
pub fn transport_list() -> CommandResult<Vec<TransportEntry>> {
    crate::serial::list()
}

/// An event on the `transport_open` channel: a `bt-hid` event or a `link-serial` one.
#[derive(Debug, Clone, Serialize)]
#[serde(untagged)]
pub enum TransportEvent {
    /// Kind `bt-hid`: `report` or `disconnected`.
    BtHid(BtHidEvent),
    /// Kind `link-serial`: `data` or `lost`.
    Serial(SerialEvent),
}

/// The transport channel, as the Bluetooth backends' sink.
struct BtEvents(Channel<TransportEvent>);

impl crate::bluetooth::EventSink<BtHidEvent> for BtEvents {
    fn emit(&self, event: BtHidEvent) {
        let _ = self.0.send(TransportEvent::BtHid(event));
    }
}

/// The transport channel, as a serial port's sink.
struct SerialEvents(Channel<TransportEvent>);

impl crate::bluetooth::EventSink<SerialEvent> for SerialEvents {
    fn emit(&self, event: SerialEvent) {
        let _ = self.0.send(TransportEvent::Serial(event));
    }
}

/// Transport kind handled by Bluetooth direct (spec §6.3).
pub const BT_HID: &str = "bt-hid";

/// Opens a transport.
/// - Kind `bt-hid`: `id` is the board address (macOS) or the HID path (Windows);
///   reports and disconnections arrive on `on_event`.
/// - Kind `link-serial`: `id` is a port path from `transport_list`; serial bytes and
///   a lost port arrive on `on_event`.
#[tauri::command(async)]
pub fn transport_open(
    state: State<'_, BtState>,
    serial: State<'_, SerialState>,
    kind: String,
    id: String,
    macos_bluetooth_direct: Option<bool>,
    on_event: Channel<TransportEvent>,
) -> CommandResult<()> {
    match kind.as_str() {
        LINK_SERIAL => serial.open(&id, SerialEvents(on_event)),
        BT_HID => {
            state.ensure_closed(&id)?;
            let board = open_bt_hid(
                &id,
                macos_bluetooth_direct.unwrap_or(false),
                &state,
                BtEvents(on_event),
            )?;
            state.insert(id, board)
        }
        _ => Err(NativeError::invalid(
            "transport_open",
            format!("unknown transport kind {kind}"),
        )),
    }
}

#[cfg(any(target_os = "macos", windows))]
fn open_bt_hid(
    id: &str,
    macos_direct: bool,
    state: &BtState,
    on_event: impl crate::bluetooth::EventSink<BtHidEvent>,
) -> CommandResult<Box<dyn crate::bluetooth::OpenBoard>> {
    crate::bluetooth::open(id, macos_direct, state.origin(), on_event)
}

#[cfg(not(any(target_os = "macos", windows)))]
fn open_bt_hid(
    _id: &str,
    _macos_direct: bool,
    _state: &BtState,
    _on_event: impl crate::bluetooth::EventSink<BtHidEvent>,
) -> CommandResult<Box<dyn crate::bluetooth::OpenBoard>> {
    Err(NativeError::not_implemented("transport_open"))
}

/// Sends on an open transport: an output report (`[reportId, ...payload]`) for
/// `bt-hid`, raw serial bytes (Link frames) for `link-serial`.
#[tauri::command(async)]
pub fn transport_send(
    state: State<'_, BtState>,
    serial: State<'_, SerialState>,
    id: String,
    bytes: Vec<u8>,
) -> CommandResult<SendResult> {
    if serial.contains(&id) {
        return serial
            .write(&id, &bytes)
            .map(|()| SendResult { method: "serial" });
    }
    state.send(&id, &bytes)
}

/// Closes an open transport; an unknown id is a no-op.
#[tauri::command(async)]
pub fn transport_close(
    state: State<'_, BtState>,
    serial: State<'_, SerialState>,
    id: String,
) -> CommandResult<()> {
    if serial.close(&id)? {
        return Ok(());
    }
    state.close(&id)
}

/// Scans for boards over Bluetooth.
#[tauri::command(async)]
pub fn bt_scan(macos_bluetooth_direct: Option<bool>) -> CommandResult<Vec<BtDevice>> {
    scan(macos_bluetooth_direct.unwrap_or(false))
}

#[cfg(any(target_os = "macos", windows))]
fn scan(macos_direct: bool) -> CommandResult<Vec<BtDevice>> {
    crate::bluetooth::scan(macos_direct)
}

#[cfg(not(any(target_os = "macos", windows)))]
fn scan(_macos_direct: bool) -> CommandResult<Vec<BtDevice>> {
    Err(NativeError::not_implemented("bt_scan"))
}

/// Pairs with a board; progress arrives on `on_step`.
#[tauri::command(async)]
pub fn bt_pair(
    state: State<'_, BtState>,
    address: String,
    macos_bluetooth_direct: Option<bool>,
    on_step: Channel<PairingStepEvent>,
) -> CommandResult<PairingResult> {
    let cancel = state.begin_pairing();
    pair(
        &address,
        macos_bluetooth_direct.unwrap_or(false),
        &on_step,
        &cancel,
    )
}

/// Stops a running `bt_pair` at its next step (#85); that `bt_pair` then fails
/// with `failure: "cancelled"`. Without a running pairing it does nothing.
#[tauri::command]
pub fn bt_pair_cancel(state: State<'_, BtState>) {
    state.cancel_pairing();
}

#[cfg(any(target_os = "macos", windows))]
fn pair(
    address: &str,
    macos_direct: bool,
    on_step: &Channel<PairingStepEvent>,
    cancel: &AtomicBool,
) -> CommandResult<PairingResult> {
    crate::bluetooth::pair(address, macos_direct, on_step, cancel)
}

#[cfg(not(any(target_os = "macos", windows)))]
fn pair(
    _address: &str,
    _macos_direct: bool,
    _on_step: &Channel<PairingStepEvent>,
    _cancel: &AtomicBool,
) -> CommandResult<PairingResult> {
    Err(NativeError::not_implemented("bt_pair"))
}

/// Starts the synthetic input of the Controller mode.
#[tauri::command]
pub fn input_start() -> CommandResult<()> {
    Err(NativeError::not_implemented("input_start"))
}

/// Stops the synthetic input of the Controller mode.
#[tauri::command]
pub fn input_stop() -> CommandResult<()> {
    Err(NativeError::not_implemented("input_stop"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn command_of(result: Result<impl std::fmt::Debug, NativeError>) -> Option<&'static str> {
        match result {
            Err(NativeError::NotImplemented { command, .. }) => Some(command),
            _ => None,
        }
    }

    #[test]
    fn unimplemented_commands_say_so() {
        assert_eq!(command_of(input_start()), Some("input_start"));
        assert_eq!(command_of(input_stop()), Some("input_stop"));
    }

    #[cfg(not(any(target_os = "macos", windows)))]
    #[test]
    fn bluetooth_is_not_implemented_on_this_os() {
        assert_eq!(command_of(scan(true)), Some("bt_scan"));
        let channel = Channel::new(|_| Ok(()));
        assert_eq!(
            command_of(pair(
                "00:00:00:00:00:00",
                true,
                &channel,
                &AtomicBool::new(false)
            )),
            Some("bt_pair")
        );
        let state = BtState::default();
        let events = Channel::new(|_| Ok(()));
        assert_eq!(
            command_of(open_bt_hid("x", true, &state, events)),
            Some("transport_open")
        );
    }

    #[test]
    fn unknown_ids_are_handled_without_a_board() {
        let state = BtState::default();
        assert!(matches!(
            state.send("x", &[0x15, 0x00]),
            Err(NativeError::InvalidArgument { .. })
        ));
        assert_eq!(state.close("x"), Ok(()));
    }

    #[test]
    fn error_serialises_as_the_ui_expects() {
        let json =
            serde_json::to_value(NativeError::not_implemented("bt_scan")).unwrap_or_default();
        assert_eq!(
            json,
            serde_json::json!({
                "kind": "notImplemented",
                "command": "bt_scan",
                "message": "bt_scan is not implemented yet"
            })
        );
    }
}
