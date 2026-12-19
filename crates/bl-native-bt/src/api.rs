//! What the pairing sequence needs from the OS. Each OS module implements
//! [`BluetoothApi`]; tests use mocks.

use std::time::{Duration, Instant};

use crate::address::BtAddress;
use crate::error::BtError;

/// A device seen by a Bluetooth scan.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FoundDevice {
    /// Device address.
    pub address: BtAddress,
    /// Name the device reported (may be empty).
    pub name: String,
    /// The device is connected now.
    pub connected: bool,
    /// The OS remembers the device (it was paired before).
    pub remembered: bool,
    /// The OS holds a link key for the device.
    pub authenticated: bool,
}

/// The OS Bluetooth calls used by [`crate::Pairer`].
pub trait BluetoothApi {
    /// Address of the host Bluetooth adapter.
    ///
    /// # Errors
    /// [`crate::BtErrorKind::NoAdapter`] when there is no usable adapter.
    fn host_address(&mut self) -> Result<BtAddress, BtError>;

    /// Runs one inquiry of about `inquiry` and returns every device seen,
    /// remembered devices included.
    ///
    /// # Errors
    /// The OS error.
    fn scan(&mut self, inquiry: Duration) -> Result<Vec<FoundDevice>, BtError>;

    /// Forgets a remembered device, so that it can be paired again.
    ///
    /// # Errors
    /// The OS error.
    fn remove_device(&mut self, address: BtAddress) -> Result<(), BtError>;

    /// Legacy PIN authentication with the 6 binary PIN bytes (PRT-14).
    ///
    /// # Errors
    /// The OS error; [`crate::BtErrorKind::AuthenticationRejected`] when the
    /// board refused the PIN.
    fn authenticate(&mut self, device: &FoundDevice, pin: [u8; 6]) -> Result<(), BtError>;

    /// Enables the HID service of a paired device, so that the OS creates its
    /// HID device.
    ///
    /// # Errors
    /// The OS error.
    fn enable_hid_service(&mut self, device: &FoundDevice) -> Result<(), BtError>;
}

/// Tells whether the board's HID device exists yet. The desktop app
/// implements it with `bl-native-hid`; this crate does not depend on hidapi.
pub trait HidProbe {
    /// Whether a board candidate is listed by the HID layer.
    fn hid_device_present(&mut self) -> bool;
}

/// Time for the pairing sequence. Tests use a virtual clock, so they never
/// sleep on real time.
pub trait PairingClock {
    /// Time since the clock started.
    fn elapsed(&self) -> Duration;
    /// Waits for `duration`.
    fn sleep(&self, duration: Duration);
}

/// The system clock.
#[derive(Debug, Clone, Copy)]
pub struct SystemClock {
    start: Instant,
}

impl SystemClock {
    /// A clock that starts now.
    #[must_use]
    pub fn new() -> Self {
        Self {
            start: Instant::now(),
        }
    }
}

impl Default for SystemClock {
    fn default() -> Self {
        Self::new()
    }
}

impl PairingClock for SystemClock {
    fn elapsed(&self) -> Duration {
        self.start.elapsed()
    }

    fn sleep(&self, duration: Duration) {
        std::thread::sleep(duration);
    }
}

#[cfg(test)]
mod tests {
    use super::{PairingClock, SystemClock};
    use std::time::Duration;

    #[test]
    fn system_clock_moves_forward() {
        let clock = SystemClock::default();
        let before = clock.elapsed();
        clock.sleep(Duration::ZERO);
        assert!(clock.elapsed() >= before);
    }
}
