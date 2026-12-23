//! Bluetooth scan, pairing and direct connection per OS for the desktop app (spec §6.5,
//! §7.3).
//!
//! Logic stays in TypeScript; this crate only gives the TypeScript stack access
//! to the operating system: it finds and pairs the board, then moves raw reports.
//!
//! - [`direct`]: platform-neutral constants, framing, pairing PIN, settings and errors
//!   of the macOS path.
//! - `macos` (macOS only): the experimental `IOBluetooth` path of issue #19, off by
//!   default ([`direct::MacosBtSettings`]); see `docs/adr/0005-macos-bluetooth.md`.
//! - [`pairing`]: the OS-independent Windows pairing sequence (issue #18), written
//!   against the [`BluetoothApi`] trait so that it is unit-tested with mocks.
//! - `windows` (Windows only) implements [`BluetoothApi`] on the Win32 Bluetooth APIs.
//! - [`win32_data`] holds the Win32 error mapping and conversions; it is plain
//!   data, tested on every OS.
//!
//! The two paths still have their own address, error and PIN types; unifying them
//! is tracked in a separate issue.

mod address;
mod api;
pub mod direct;
mod error;
pub mod pairing;
mod pin;
pub mod win32_data;
#[cfg(windows)]
pub mod windows;

// The macOS module calls IOBluetooth through `objc2`, which needs `unsafe` for every
// Objective-C call. The unsafety is confined to that module; each block states why it
// holds. The rest of the workspace keeps `unsafe_code = "deny"`.
#[cfg(target_os = "macos")]
#[allow(unsafe_code)]
pub mod macos;

pub use address::{AddressError, BtAddress};
pub use api::{BluetoothApi, FoundDevice, HidProbe, PairingClock, SystemClock};
pub use error::{BtError, BtErrorKind, FailureAdvice, PairingError, PairingFailure};
pub use pairing::{
    DeviceKind, DiagnosticEntry, Pairer, PairingConfig, PairingOutcome, PairingStep, classify_name,
};
pub use pin::{PinSource, pairing_pin};

/// Name of this crate, as Cargo knows it.
pub const CRATE_NAME: &str = env!("CARGO_PKG_NAME");

#[cfg(test)]
mod tests {
    use super::CRATE_NAME;

    #[test]
    fn crate_name_is_set() {
        assert_eq!(CRATE_NAME, "bl-native-bt");
    }

    /// macOS stops an app that touches Bluetooth without this key (ADR-0005).
    #[test]
    fn macos_bundle_declares_bluetooth_usage() {
        let plist = include_str!("../../../apps/desktop/src-tauri/Info.plist");
        let key = "<key>NSBluetoothAlwaysUsageDescription</key>";
        let after = plist.split_once(key).map(|(_, rest)| rest.trim_start());
        let text = after
            .and_then(|rest| rest.strip_prefix("<string>"))
            .and_then(|rest| rest.split_once("</string>"))
            .map(|(text, _)| text.trim());
        assert!(
            text.is_some_and(|text| text.len() > 20),
            "missing or empty usage text"
        );
    }
}
