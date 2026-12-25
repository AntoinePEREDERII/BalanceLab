//! Errors returned to the UI. Serialised as `NativeError` in `apps/desktop/src/native.ts`.

use bl_native_bt::direct::DirectError;
use bl_native_bt::{BtError, PairingError, Remedy};
use serde::Serialize;

/// Error returned by every native command. Serialised with `kind` as the tag.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum NativeError {
    /// The command exists but has no implementation yet (on this OS or for this kind).
    NotImplemented {
        /// Name of the command, as the UI calls it.
        command: &'static str,
        /// Human-readable explanation, in English.
        message: String,
    },
    /// The UI passed an argument the command cannot use (bad address, unknown id…).
    InvalidArgument {
        /// Name of the command.
        command: &'static str,
        /// What was wrong, in English.
        message: String,
    },
    /// A file could not be written (spec §11, storage failure).
    Storage {
        /// Name of the command.
        command: &'static str,
        /// The OS error, in English or the OS language. Never the path: it may hold a name.
        message: String,
    },
    /// A Bluetooth direct error, with what the UI should offer (spec §11).
    Bluetooth {
        /// Name of the command.
        command: &'static str,
        /// `bl_native_bt::Remedy` key: `enableSetting`, `grantPermission`,
        /// `turnBluetoothOn`, `retryWithSync`, `reconnect` or `useLink`.
        remedy: &'static str,
        /// English text for the diagnostics; the UI shows its own text per remedy.
        message: String,
        /// Where the Windows pairing sequence stopped (`PairingFailure` id).
        #[serde(skip_serializing_if = "Option::is_none")]
        failure: Option<&'static str>,
        /// What the pairing assistant suggests (`FailureAdvice` ids), in order.
        #[serde(skip_serializing_if = "Option::is_none")]
        advice: Option<Vec<&'static str>>,
    },
    /// A Link serial port error (spec §11: Link unplugged or not found).
    Serial {
        /// Name of the command.
        command: &'static str,
        /// `plugInLink`, `closeOtherApp` or `replugLink`; the UI shows its own text.
        remedy: &'static str,
        /// The system's message, for the diagnostics.
        message: String,
    },
}

impl NativeError {
    /// Builds the error for a command that is declared but not implemented.
    #[must_use]
    pub fn not_implemented(command: &'static str) -> Self {
        Self::NotImplemented {
            command,
            message: format!("{command} is not implemented yet"),
        }
    }

    /// Builds the error for an unusable argument.
    #[must_use]
    pub fn invalid(command: &'static str, message: impl Into<String>) -> Self {
        Self::InvalidArgument {
            command,
            message: message.into(),
        }
    }

    /// Builds the error for a file that could not be written.
    #[must_use]
    pub fn storage(command: &'static str, message: impl Into<String>) -> Self {
        Self::Storage {
            command,
            message: message.into(),
        }
    }

    /// A Bluetooth error with only a remedy and a message.
    #[must_use]
    pub fn bluetooth(command: &'static str, remedy: Remedy, message: impl Into<String>) -> Self {
        Self::Bluetooth {
            command,
            remedy: remedy.as_str(),
            message: message.into(),
            failure: None,
            advice: None,
        }
    }

    /// From a Link serial port error.
    #[must_use]
    pub fn from_serial(command: &'static str, error: &bl_native_serial::SerialError) -> Self {
        Self::Serial {
            command,
            remedy: crate::serial::remedy(error.kind),
            message: error.message.clone(),
        }
    }

    /// From a macOS session error.
    #[must_use]
    pub fn from_direct(command: &'static str, error: &DirectError) -> Self {
        Self::bluetooth(command, error.remedy(), error.to_string())
    }

    /// From one failed OS Bluetooth call (Windows).
    #[must_use]
    pub fn from_os(command: &'static str, error: &BtError) -> Self {
        Self::bluetooth(command, error.kind.remedy(), error.to_string())
    }

    /// From a failed Windows pairing sequence, with its failure and advice.
    #[must_use]
    pub fn from_pairing(command: &'static str, error: &PairingError) -> Self {
        Self::Bluetooth {
            command,
            remedy: error.failure.remedy().as_str(),
            message: error.to_string(),
            failure: Some(error.failure.as_str()),
            advice: Some(
                error
                    .failure
                    .advice()
                    .into_iter()
                    .map(bl_native_bt::FailureAdvice::as_str)
                    .collect(),
            ),
        }
    }
}

impl std::fmt::Display for NativeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::NotImplemented { message, .. }
            | Self::InvalidArgument { message, .. }
            | Self::Storage { message, .. }
            | Self::Bluetooth { message, .. }
            | Self::Serial { message, .. } => f.write_str(message),
        }
    }
}

impl std::error::Error for NativeError {}

#[cfg(test)]
mod tests {
    use super::*;
    use bl_native_bt::{BtErrorKind, PairingFailure};
    use serde_json::json;

    fn to_json(error: &NativeError) -> serde_json::Value {
        serde_json::to_value(error).unwrap_or_default()
    }

    #[test]
    fn bluetooth_error_serialises_as_the_ui_expects() {
        let error = NativeError::from_direct(
            "bt_pair",
            &DirectError::PairingTimeout {
                pin_requested: false,
            },
        );
        assert_eq!(
            to_json(&error),
            json!({
                "kind": "bluetooth",
                "command": "bt_pair",
                "remedy": "useLink",
                "message": "pairing timed out without a PIN request"
            })
        );
    }

    #[test]
    fn the_six_remedy_names_reach_the_ui() {
        let names: Vec<serde_json::Value> = [
            DirectError::Disabled,
            DirectError::PermissionDenied,
            DirectError::BluetoothOff,
            DirectError::Pairing(1),
            DirectError::ConnectionLost,
            DirectError::Unsupported,
        ]
        .iter()
        .map(|e| to_json(&NativeError::from_direct("bt_scan", e))["remedy"].clone())
        .collect();
        assert_eq!(
            names,
            [
                "enableSetting",
                "grantPermission",
                "turnBluetoothOn",
                "retryWithSync",
                "reconnect",
                "useLink"
            ]
        );
    }

    #[test]
    fn pairing_error_carries_failure_and_advice() {
        let error = PairingError {
            failure: PairingFailure::BoardNotFound {
                saw_wii_remote: true,
            },
            last_error: None,
            diagnostics: Vec::new(),
        };
        let value = to_json(&NativeError::from_pairing("bt_pair", &error));
        assert_eq!(value["remedy"], "retryWithSync");
        assert_eq!(value["failure"], "board-not-found");
        assert_eq!(
            value["advice"],
            json!(["not-a-balance-board", "press-sync-and-retry", "use-link"])
        );
    }

    #[test]
    fn os_error_maps_its_kind() {
        let error = BtError::new(BtErrorKind::NoAdapter, "BluetoothFindFirstRadio");
        assert_eq!(
            to_json(&NativeError::from_os("bt_scan", &error))["remedy"],
            "turnBluetoothOn"
        );
    }

    #[test]
    fn invalid_argument_serialises() {
        assert_eq!(
            to_json(&NativeError::invalid("transport_send", "unknown id")),
            json!({"kind": "invalidArgument", "command": "transport_send", "message": "unknown id"})
        );
    }
}
