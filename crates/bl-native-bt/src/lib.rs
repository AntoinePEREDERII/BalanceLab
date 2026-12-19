//! Bluetooth scan and pairing helpers per OS for the desktop app (spec §6.5).
//!
//! Logic stays in TypeScript; this crate only gives the TypeScript stack access
//! to the operating system. It finds the board, pairs it and enables its HID
//! service so that `bl-native-hid` can open it (spec §7.3).
//!
//! - [`pairing`] is the OS-independent pairing sequence, written against the
//!   [`BluetoothApi`] trait so that it is unit-tested with mocks.
//! - `windows` (Windows only) implements [`BluetoothApi`] on the Win32
//!   Bluetooth APIs.
//! - [`win32_data`] holds the Win32 error mapping and conversions; it is plain
//!   data, tested on every OS.

mod address;
mod api;
mod error;
pub mod pairing;
mod pin;
pub mod win32_data;
#[cfg(windows)]
pub mod windows;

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
}
