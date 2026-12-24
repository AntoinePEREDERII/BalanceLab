//! HID access to the board through hidapi for the desktop app (spec §6.5).
//!
//! This crate is a thin layer: it finds the board's HID device, reads input
//! reports with a native timestamp and writes output reports. It never parses
//! a report; the protocol lives in TypeScript (`packages/protocol`).
//!
//! - [`ids`] matches devices by VID/PID and name (PRT-02, PRT-03).
//! - [`BoardDevice`] wraps an open handle: timestamped reads and the
//!   `WriteFile` / `HidD_SetOutputReport` fallback for output reports (spec §7.3).
//! - [`HidapiBackend`] is the real backend on hidapi.

mod backend;
mod clock;
mod device;
mod error;
pub mod ids;
mod report;

pub use backend::{HidBackend, HidDeviceInfo, HidapiBackend, board_path};
pub use clock::{MonotonicClock, StdClock};
pub use device::{BoardDevice, HidHandle, OutputMethod, OutputPolicy};
pub use error::HidError;
pub use report::{RawReport, ReportClock};

/// Name of this crate, as Cargo knows it.
pub const CRATE_NAME: &str = env!("CARGO_PKG_NAME");

#[cfg(test)]
mod tests {
    use super::CRATE_NAME;

    #[test]
    fn crate_name_is_set() {
        assert_eq!(CRATE_NAME, "bl-native-hid");
    }
}
