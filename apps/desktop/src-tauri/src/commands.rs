//! Tauri commands of spec §6.5. Each one returns `NativeError::NotImplemented`
//! until a transport thread implements it (T3 for serial, T4 for Bluetooth).
//! Arguments are placeholders: the implementing thread fixes them.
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

use crate::error::NativeError;

type CommandResult<T> = Result<T, NativeError>;

/// Lists the available transports (serial ports, HID devices).
#[tauri::command]
pub fn transport_list() -> CommandResult<Vec<String>> {
    Err(NativeError::not_implemented("transport_list"))
}

/// Opens a transport by id.
#[tauri::command]
pub fn transport_open(id: String) -> CommandResult<()> {
    let _ = id;
    Err(NativeError::not_implemented("transport_open"))
}

/// Sends an output report (`[reportId, ...payload]`) on an open transport.
#[tauri::command]
pub fn transport_send(id: String, bytes: Vec<u8>) -> CommandResult<()> {
    let _ = (id, bytes);
    Err(NativeError::not_implemented("transport_send"))
}

/// Closes an open transport.
#[tauri::command]
pub fn transport_close(id: String) -> CommandResult<()> {
    let _ = id;
    Err(NativeError::not_implemented("transport_close"))
}

/// Scans for boards over Bluetooth.
#[tauri::command]
pub fn bt_scan() -> CommandResult<Vec<String>> {
    Err(NativeError::not_implemented("bt_scan"))
}

/// Pairs with a board by Bluetooth address.
#[tauri::command]
pub fn bt_pair(address: String) -> CommandResult<()> {
    let _ = address;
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

    fn command_of(result: Result<impl std::fmt::Debug, NativeError>) -> &'static str {
        match result.unwrap_err() {
            NativeError::NotImplemented { command, .. } => command,
        }
    }

    #[test]
    fn every_command_reports_not_implemented() {
        assert_eq!(command_of(transport_list()), "transport_list");
        assert_eq!(command_of(transport_open("x".into())), "transport_open");
        assert_eq!(
            command_of(transport_send("x".into(), vec![0x12])),
            "transport_send"
        );
        assert_eq!(command_of(transport_close("x".into())), "transport_close");
        assert_eq!(command_of(bt_scan()), "bt_scan");
        assert_eq!(command_of(bt_pair("00:00:00:00:00:00".into())), "bt_pair");
        assert_eq!(command_of(input_start()), "input_start");
        assert_eq!(command_of(input_stop()), "input_stop");
    }

    #[test]
    fn error_serialises_as_the_ui_expects() {
        let json = serde_json::to_value(NativeError::not_implemented("bt_scan")).unwrap();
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
