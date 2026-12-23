//! Plain data and conversions used by the Windows module: Win32 error codes,
//! inquiry length, device names and the HID service UUID.
//!
//! Compiled on every OS so that it is tested everywhere. Error code values
//! come from the Win32 system error code list (`winerror.h`).

use std::time::Duration;

use crate::error::{BtError, BtErrorKind};

/// One inquiry unit of `BLUETOOTH_DEVICE_SEARCH_PARAMS.cTimeoutMultiplier`.
pub const INQUIRY_UNIT: Duration = Duration::from_millis(1_280);

/// Largest `cTimeoutMultiplier` the API accepts.
pub const MAX_INQUIRY_UNITS: u8 = 48;

/// Bluetooth SIG UUID of the HID service class (`0x1124` on the Bluetooth base
/// UUID): `00001124-0000-1000-8000-00805F9B34FB`, as `(data1, data2, data3, data4)`.
pub const HID_SERVICE_UUID: (u32, u16, u16, [u8; 8]) = (
    0x0000_1124,
    0x0000,
    0x1000,
    [0x80, 0x00, 0x00, 0x80, 0x5F, 0x9B, 0x34, 0xFB],
);

/// `cTimeoutMultiplier` for an inquiry of about `inquiry`: rounded up, at
/// least 1, at most [`MAX_INQUIRY_UNITS`].
#[must_use]
pub fn inquiry_units(inquiry: Duration) -> u8 {
    let unit = INQUIRY_UNIT.as_millis();
    let units = inquiry.as_millis().div_ceil(unit);
    u8::try_from(units.clamp(1, u128::from(MAX_INQUIRY_UNITS))).unwrap_or(MAX_INQUIRY_UNITS)
}

/// A device name from a NUL-terminated UTF-16 buffer (`szName`).
#[must_use]
pub fn utf16_name(buffer: &[u16]) -> String {
    let end = buffer.iter().position(|&c| c == 0).unwrap_or(buffer.len());
    String::from_utf16_lossy(&buffer[..end])
}

/// `ERROR_SUCCESS`.
pub const ERROR_SUCCESS: u32 = 0;
/// `ERROR_GEN_FAILURE`.
pub const ERROR_GEN_FAILURE: u32 = 31;
/// `ERROR_INVALID_PARAMETER`.
pub const ERROR_INVALID_PARAMETER: u32 = 87;
/// `ERROR_BUSY`.
pub const ERROR_BUSY: u32 = 170;
/// `ERROR_NO_MORE_ITEMS`: no (more) radio or device found. For
/// `BluetoothAuthenticateDeviceEx` it means the device is already
/// authenticated.
pub const ERROR_NO_MORE_ITEMS: u32 = 259;
/// `ERROR_SERVICE_DOES_NOT_EXIST`.
pub const ERROR_SERVICE_DOES_NOT_EXIST: u32 = 1060;
/// `ERROR_DEVICE_NOT_CONNECTED`.
pub const ERROR_DEVICE_NOT_CONNECTED: u32 = 1167;
/// `ERROR_NOT_FOUND`.
pub const ERROR_NOT_FOUND: u32 = 1168;
/// `ERROR_CANCELLED`.
pub const ERROR_CANCELLED: u32 = 1223;
/// `ERROR_NOT_AUTHENTICATED`.
pub const ERROR_NOT_AUTHENTICATED: u32 = 1244;
/// `ERROR_TIMEOUT`.
pub const ERROR_TIMEOUT: u32 = 1460;

/// The kind of a Win32 error code returned by a Bluetooth call.
#[must_use]
pub fn classify(code: u32) -> BtErrorKind {
    match code {
        ERROR_TIMEOUT => BtErrorKind::Timeout,
        ERROR_NOT_AUTHENTICATED => BtErrorKind::AuthenticationRejected,
        ERROR_CANCELLED => BtErrorKind::Cancelled,
        ERROR_NOT_FOUND | ERROR_DEVICE_NOT_CONNECTED | ERROR_NO_MORE_ITEMS => BtErrorKind::NotFound,
        ERROR_BUSY => BtErrorKind::Busy,
        _ => BtErrorKind::Other,
    }
}

/// A [`BtError`] for a failed Win32 call.
#[must_use]
pub fn error(operation: &'static str, code: u32) -> BtError {
    BtError {
        kind: classify(code),
        operation,
        os_code: Some(code),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_map_to_kinds() {
        assert_eq!(classify(ERROR_TIMEOUT), BtErrorKind::Timeout);
        assert_eq!(
            classify(ERROR_NOT_AUTHENTICATED),
            BtErrorKind::AuthenticationRejected
        );
        assert_eq!(classify(ERROR_CANCELLED), BtErrorKind::Cancelled);
        assert_eq!(classify(ERROR_NOT_FOUND), BtErrorKind::NotFound);
        assert_eq!(classify(ERROR_DEVICE_NOT_CONNECTED), BtErrorKind::NotFound);
        assert_eq!(classify(ERROR_NO_MORE_ITEMS), BtErrorKind::NotFound);
        assert_eq!(classify(ERROR_BUSY), BtErrorKind::Busy);
        assert_eq!(classify(ERROR_GEN_FAILURE), BtErrorKind::Other);
        assert_eq!(classify(ERROR_INVALID_PARAMETER), BtErrorKind::Other);
        assert_eq!(classify(ERROR_SERVICE_DOES_NOT_EXIST), BtErrorKind::Other);
        assert_eq!(classify(ERROR_SUCCESS), BtErrorKind::Other);
    }

    #[test]
    fn inquiry_units_round_up_and_clamp() {
        assert_eq!(inquiry_units(Duration::ZERO), 1);
        assert_eq!(inquiry_units(Duration::from_millis(1_280)), 1);
        assert_eq!(inquiry_units(Duration::from_millis(1_281)), 2);
        assert_eq!(inquiry_units(Duration::from_millis(5_120)), 4);
        assert_eq!(inquiry_units(Duration::from_mins(5)), 48);
    }

    #[test]
    fn names_stop_at_the_first_nul() {
        let mut buffer = [0_u16; 248];
        for (slot, c) in buffer.iter_mut().zip("Nintendo RVL-WBC-01".encode_utf16()) {
            *slot = c;
        }
        assert_eq!(utf16_name(&buffer), "Nintendo RVL-WBC-01");
        assert_eq!(utf16_name(&[0x41, 0x42]), "AB");
        assert_eq!(utf16_name(&[]), "");
    }

    #[test]
    fn hid_service_uuid_is_0x1124_on_the_base_uuid() {
        assert_eq!(HID_SERVICE_UUID.0, 0x1124);
        assert_eq!(HID_SERVICE_UUID.2, 0x1000);
        assert_eq!(
            HID_SERVICE_UUID.3,
            [0x80, 0x00, 0x00, 0x80, 0x5F, 0x9B, 0x34, 0xFB]
        );
    }

    #[test]
    fn error_keeps_the_code_and_the_call() {
        let err = error("BluetoothSetServiceState", ERROR_GEN_FAILURE);
        assert_eq!(err.kind, BtErrorKind::Other);
        assert_eq!(err.os_code, Some(31));
        assert_eq!(err.operation, "BluetoothSetServiceState");
    }
}
