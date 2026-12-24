//! Errors and what the pairing assistant suggests for each (spec §11).

use std::fmt;

use crate::pairing::DiagnosticEntry;

/// Kind of an OS Bluetooth error.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BtErrorKind {
    /// No Bluetooth adapter, or it is switched off.
    NoAdapter,
    /// The operation timed out.
    Timeout,
    /// The device refused the authentication.
    AuthenticationRejected,
    /// The user or the OS cancelled the operation.
    Cancelled,
    /// The device is unknown to the OS or out of range.
    NotFound,
    /// The adapter is busy with another operation.
    Busy,
    /// Any other OS error.
    Other,
}

/// An OS Bluetooth error.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BtError {
    /// What went wrong.
    pub kind: BtErrorKind,
    /// The OS call that failed, for diagnostics.
    pub operation: &'static str,
    /// The raw OS error code, when there is one.
    pub os_code: Option<u32>,
}

impl BtError {
    /// An error without an OS code.
    #[must_use]
    pub fn new(kind: BtErrorKind, operation: &'static str) -> Self {
        Self {
            kind,
            operation,
            os_code: None,
        }
    }
}

impl fmt::Display for BtError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} failed ({:?}", self.operation, self.kind)?;
        if let Some(code) = self.os_code {
            write!(f, ", OS code {code}")?;
        }
        write!(f, ")")
    }
}

impl std::error::Error for BtError {}

/// What the UI should do about a Bluetooth direct error (spec §11), on every OS.
/// The UI owns the wording (FR/EN); [`Remedy::as_str`] is its stable key.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Remedy {
    /// Turn the experimental option on first.
    EnableSetting,
    /// Grant Bluetooth access in System Settings → Privacy & Security → Bluetooth.
    GrantPermission,
    /// Turn Bluetooth on.
    TurnBluetoothOn,
    /// Retry, with the SYNC-button instructions (spec §11, "board not answering pairing").
    RetryWithSync,
    /// Reconnect with backoff (spec §11, "connection lost").
    Reconnect,
    /// Use the BalanceLab Link instead (spec §7.3: the Link is the macOS fallback).
    UseLink,
}

impl Remedy {
    /// Stable key for the UI, in camelCase (`retryWithSync`).
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::EnableSetting => "enableSetting",
            Self::GrantPermission => "grantPermission",
            Self::TurnBluetoothOn => "turnBluetoothOn",
            Self::RetryWithSync => "retryWithSync",
            Self::Reconnect => "reconnect",
            Self::UseLink => "useLink",
        }
    }
}

impl BtErrorKind {
    /// The remedy for an OS error of this kind, so that both OS paths share one
    /// vocabulary (spec §11).
    #[must_use]
    pub fn remedy(self) -> Remedy {
        match self {
            Self::NoAdapter => Remedy::TurnBluetoothOn,
            Self::Timeout
            | Self::AuthenticationRejected
            | Self::Cancelled
            | Self::NotFound
            | Self::Busy => Remedy::RetryWithSync,
            Self::Other => Remedy::UseLink,
        }
    }
}

/// Where the pairing sequence stopped.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PairingFailure {
    /// No usable Bluetooth adapter.
    NoAdapter,
    /// No board answered the scan before the timeout (spec §11, "Board not
    /// answering pairing").
    BoardNotFound {
        /// A Wii Remote answered instead (PRT-02): wrong device.
        saw_wii_remote: bool,
    },
    /// Every PIN variant and retry was refused (PRT-14).
    AuthenticationFailed,
    /// The HID service could not be enabled.
    HidServiceFailed,
    /// Paired, but no HID device appeared before the timeout.
    HidDeviceTimeout,
    /// The user cancelled.
    Cancelled,
}

impl PairingFailure {
    /// Stable identifier for the UI and the logs.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::NoAdapter => "no-adapter",
            Self::BoardNotFound { .. } => "board-not-found",
            Self::AuthenticationFailed => "authentication-failed",
            Self::HidServiceFailed => "hid-service-failed",
            Self::HidDeviceTimeout => "hid-device-timeout",
            Self::Cancelled => "cancelled",
        }
    }

    /// The remedy shared with the macOS path (spec §11).
    #[must_use]
    pub fn remedy(self) -> Remedy {
        match self {
            Self::NoAdapter => Remedy::TurnBluetoothOn,
            Self::BoardNotFound { .. }
            | Self::AuthenticationFailed
            | Self::HidServiceFailed
            | Self::HidDeviceTimeout
            | Self::Cancelled => Remedy::RetryWithSync,
        }
    }

    /// What the assistant suggests, in order (spec §11: retry, SYNC-button
    /// instructions, Link suggestion).
    #[must_use]
    pub fn advice(self) -> Vec<FailureAdvice> {
        use FailureAdvice as A;
        match self {
            Self::NoAdapter => vec![A::CheckAdapter, A::UseLink],
            Self::BoardNotFound {
                saw_wii_remote: true,
            } => vec![A::NotABalanceBoard, A::PressSyncAndRetry, A::UseLink],
            Self::BoardNotFound {
                saw_wii_remote: false,
            }
            | Self::HidDeviceTimeout => vec![A::PressSyncAndRetry, A::UseLink],
            Self::AuthenticationFailed | Self::HidServiceFailed => {
                vec![A::RemoveBoardInSettings, A::PressSyncAndRetry, A::UseLink]
            }
            Self::Cancelled => Vec::new(),
        }
    }
}

/// One suggestion shown by the pairing assistant. The UI owns the wording
/// (FR/EN); [`FailureAdvice::as_str`] is its translation key.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FailureAdvice {
    /// Check that Bluetooth is on and the adapter works.
    CheckAdapter,
    /// Press the SYNC button again and retry.
    PressSyncAndRetry,
    /// Remove the board in the OS Bluetooth settings, then retry.
    RemoveBoardInSettings,
    /// The device found is a Wii Remote, not the board.
    NotABalanceBoard,
    /// Use the BalanceLab Link instead.
    UseLink,
}

impl FailureAdvice {
    /// Stable identifier, used as the UI translation key.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::CheckAdapter => "check-adapter",
            Self::PressSyncAndRetry => "press-sync-and-retry",
            Self::RemoveBoardInSettings => "remove-board-in-settings",
            Self::NotABalanceBoard => "not-a-balance-board",
            Self::UseLink => "use-link",
        }
    }
}

/// The pairing sequence failed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PairingError {
    /// Where it stopped.
    pub failure: PairingFailure,
    /// The last OS error, if one caused the failure.
    pub last_error: Option<BtError>,
    /// What happened, without personal data, for "Copy diagnostics".
    pub diagnostics: Vec<DiagnosticEntry>,
}

impl fmt::Display for PairingError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "pairing failed: {}", self.failure.as_str())?;
        if let Some(err) = &self.last_error {
            write!(f, " ({err})")?;
        }
        Ok(())
    }
}

impl std::error::Error for PairingError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn remedy_keys_are_camel_case() {
        let keys: Vec<&str> = [
            Remedy::EnableSetting,
            Remedy::GrantPermission,
            Remedy::TurnBluetoothOn,
            Remedy::RetryWithSync,
            Remedy::Reconnect,
            Remedy::UseLink,
        ]
        .into_iter()
        .map(Remedy::as_str)
        .collect();
        assert_eq!(
            keys,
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
    fn os_error_kinds_share_the_remedies() {
        assert_eq!(BtErrorKind::NoAdapter.remedy(), Remedy::TurnBluetoothOn);
        assert_eq!(
            BtErrorKind::AuthenticationRejected.remedy(),
            Remedy::RetryWithSync
        );
        assert_eq!(BtErrorKind::Other.remedy(), Remedy::UseLink);
        assert_eq!(PairingFailure::NoAdapter.remedy(), Remedy::TurnBluetoothOn);
        assert_eq!(
            PairingFailure::AuthenticationFailed.remedy(),
            Remedy::RetryWithSync
        );
    }

    #[test]
    fn every_failure_but_cancel_ends_with_the_link_suggestion() {
        let failures = [
            PairingFailure::NoAdapter,
            PairingFailure::BoardNotFound {
                saw_wii_remote: false,
            },
            PairingFailure::BoardNotFound {
                saw_wii_remote: true,
            },
            PairingFailure::AuthenticationFailed,
            PairingFailure::HidServiceFailed,
            PairingFailure::HidDeviceTimeout,
        ];
        for failure in failures {
            assert_eq!(
                failure.advice().last(),
                Some(&FailureAdvice::UseLink),
                "{failure:?}"
            );
        }
        assert_eq!(
            PairingFailure::Cancelled.advice(),
            Vec::<FailureAdvice>::new()
        );
    }

    #[test]
    fn board_not_answering_suggests_sync_and_retry() {
        let advice = PairingFailure::BoardNotFound {
            saw_wii_remote: false,
        }
        .advice();
        assert_eq!(
            advice,
            vec![FailureAdvice::PressSyncAndRetry, FailureAdvice::UseLink]
        );
    }

    #[test]
    fn identifiers_are_stable() {
        let ids: Vec<&str> = [
            PairingFailure::NoAdapter,
            PairingFailure::BoardNotFound {
                saw_wii_remote: false,
            },
            PairingFailure::AuthenticationFailed,
            PairingFailure::HidServiceFailed,
            PairingFailure::HidDeviceTimeout,
            PairingFailure::Cancelled,
        ]
        .iter()
        .map(|f| f.as_str())
        .collect();
        assert_eq!(
            ids,
            [
                "no-adapter",
                "board-not-found",
                "authentication-failed",
                "hid-service-failed",
                "hid-device-timeout",
                "cancelled"
            ]
        );
        let advice: Vec<&str> = [
            FailureAdvice::CheckAdapter,
            FailureAdvice::PressSyncAndRetry,
            FailureAdvice::RemoveBoardInSettings,
            FailureAdvice::NotABalanceBoard,
            FailureAdvice::UseLink,
        ]
        .iter()
        .map(|a| a.as_str())
        .collect();
        assert_eq!(
            advice,
            [
                "check-adapter",
                "press-sync-and-retry",
                "remove-board-in-settings",
                "not-a-balance-board",
                "use-link"
            ]
        );
    }

    #[test]
    fn errors_display_their_cause() {
        let mut err = BtError::new(BtErrorKind::Timeout, "BluetoothAuthenticateDeviceEx");
        assert_eq!(
            err.to_string(),
            "BluetoothAuthenticateDeviceEx failed (Timeout)"
        );
        err.os_code = Some(1460);
        assert_eq!(
            err.to_string(),
            "BluetoothAuthenticateDeviceEx failed (Timeout, OS code 1460)"
        );
        let pairing = PairingError {
            failure: PairingFailure::AuthenticationFailed,
            last_error: Some(err),
            diagnostics: Vec::new(),
        };
        assert_eq!(
            pairing.to_string(),
            "pairing failed: authentication-failed (BluetoothAuthenticateDeviceEx failed (Timeout, OS code 1460))"
        );
        let bare = PairingError {
            failure: PairingFailure::Cancelled,
            last_error: None,
            diagnostics: Vec::new(),
        };
        assert_eq!(bare.to_string(), "pairing failed: cancelled");
    }
}
