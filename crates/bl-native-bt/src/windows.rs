//! Windows implementation of [`BluetoothApi`] on the Win32 Bluetooth APIs
//! (spec §7.3): radio lookup, inquiry, legacy PIN authentication through
//! `BluetoothAuthenticateDeviceEx`, and `BluetoothSetServiceState` for HID.
//!
//! Written from Microsoft's API documentation. Real pairing is verified on the
//! hardware day (J+21 steps WBT-1 to WBT-3); until then the issue keeps
//! `needs-hardware`.
#![allow(unsafe_code)]

use std::ffi::c_void;
use std::sync::atomic::{AtomicI32, AtomicU32, Ordering};

use windows_sys::Win32::Devices::Bluetooth::{
    BLUETOOTH_ADDRESS, BLUETOOTH_ADDRESS_0, BLUETOOTH_AUTHENTICATE_RESPONSE,
    BLUETOOTH_AUTHENTICATION_CALLBACK_PARAMS, BLUETOOTH_AUTHENTICATION_METHOD_LEGACY,
    BLUETOOTH_DEVICE_INFO, BLUETOOTH_DEVICE_SEARCH_PARAMS, BLUETOOTH_FIND_RADIO_PARAMS,
    BLUETOOTH_PIN_INFO, BLUETOOTH_RADIO_INFO, BLUETOOTH_SERVICE_ENABLE,
    BluetoothAuthenticateDeviceEx, BluetoothFindDeviceClose, BluetoothFindFirstDevice,
    BluetoothFindFirstRadio, BluetoothFindNextDevice, BluetoothFindRadioClose,
    BluetoothGetDeviceInfo, BluetoothGetRadioInfo, BluetoothRegisterForAuthenticationEx,
    BluetoothRemoveDevice, BluetoothSendAuthenticationResponseEx, BluetoothSetServiceState,
    BluetoothUnregisterAuthentication, MITMProtectionNotRequired,
};
use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, HANDLE};
use windows_sys::core::GUID;

use crate::address::BtAddress;
use crate::api::{BluetoothApi, FoundDevice};
use crate::error::{BtError, BtErrorKind};
use crate::win32_data::{self, ERROR_NO_MORE_ITEMS, ERROR_SUCCESS};

/// `dwSize` value for a Win32 struct.
fn size_of_u32<T>() -> u32 {
    u32::try_from(std::mem::size_of::<T>()).unwrap_or(u32::MAX)
}

fn win_address(address: BtAddress) -> BLUETOOTH_ADDRESS {
    BLUETOOTH_ADDRESS {
        Anonymous: BLUETOOTH_ADDRESS_0 {
            rgBytes: address.to_le_bytes(),
        },
    }
}

fn from_win_address(address: BLUETOOTH_ADDRESS) -> BtAddress {
    // SAFETY: both union fields are plain integers covering the same bytes;
    // reading the byte view is always valid.
    let bytes = unsafe { address.Anonymous.rgBytes };
    BtAddress::from_le_bytes(bytes)
}

fn found_device(info: &BLUETOOTH_DEVICE_INFO) -> FoundDevice {
    FoundDevice {
        address: from_win_address(info.Address),
        name: win32_data::utf16_name(&info.szName),
        connected: info.fConnected != 0,
        remembered: info.fRemembered != 0,
        authenticated: info.fAuthenticated != 0,
    }
}

fn check(operation: &'static str, code: u32) -> Result<(), BtError> {
    if code == ERROR_SUCCESS {
        Ok(())
    } else {
        Err(win32_data::error(operation, code))
    }
}

/// The first local Bluetooth radio, opened through the Win32 APIs.
#[derive(Debug)]
pub struct Win32Bluetooth {
    radio: HANDLE,
}

impl Win32Bluetooth {
    /// Opens the first Bluetooth radio.
    ///
    /// # Errors
    /// [`BtErrorKind::NoAdapter`] when Windows reports no radio.
    pub fn open_first_radio() -> Result<Self, BtError> {
        let params = BLUETOOTH_FIND_RADIO_PARAMS {
            dwSize: size_of_u32::<BLUETOOTH_FIND_RADIO_PARAMS>(),
        };
        let mut radio: HANDLE = std::ptr::null_mut();
        // SAFETY: `params` and `radio` are valid for the call.
        let find = unsafe { BluetoothFindFirstRadio(&raw const params, &raw mut radio) };
        if find.is_null() {
            // SAFETY: no precondition.
            let code = unsafe { GetLastError() };
            return Err(BtError {
                kind: BtErrorKind::NoAdapter,
                operation: "BluetoothFindFirstRadio",
                os_code: Some(code),
            });
        }
        // SAFETY: `find` is the valid handle returned above, closed once.
        unsafe { BluetoothFindRadioClose(find) };
        Ok(Self { radio })
    }

    fn device_info(&self, address: BtAddress) -> Result<BLUETOOTH_DEVICE_INFO, BtError> {
        let mut info = BLUETOOTH_DEVICE_INFO {
            dwSize: size_of_u32::<BLUETOOTH_DEVICE_INFO>(),
            Address: win_address(address),
            ..BLUETOOTH_DEVICE_INFO::default()
        };
        // SAFETY: `self.radio` is open; `info` is valid and sized.
        let code = unsafe { BluetoothGetDeviceInfo(self.radio, &raw mut info) };
        check("BluetoothGetDeviceInfo", code)?;
        Ok(info)
    }
}

impl Drop for Win32Bluetooth {
    fn drop(&mut self) {
        // SAFETY: the radio handle was opened by `open_first_radio` and is
        // closed only here.
        unsafe { CloseHandle(self.radio) };
    }
}

/// Shared with the authentication callback, which Windows calls on another
/// thread while `BluetoothAuthenticateDeviceEx` runs.
struct AuthContext {
    radio: HANDLE,
    pin: [u8; 6],
    response_code: AtomicU32,
    method: AtomicI32,
}

/// Answers a legacy PIN request with the binary PIN (PRT-14). Any other
/// method is refused: the board only does legacy pairing.
unsafe extern "system" fn auth_callback(
    param: *const c_void,
    params: *const BLUETOOTH_AUTHENTICATION_CALLBACK_PARAMS,
) -> windows_sys::core::BOOL {
    if param.is_null() || params.is_null() {
        return 0;
    }
    // SAFETY: `param` points to the `AuthContext` that outlives the
    // registration; `params` is valid for the duration of the callback.
    let (ctx, params) = unsafe { (&*param.cast::<AuthContext>(), &*params) };
    ctx.method
        .store(params.authenticationMethod, Ordering::SeqCst);

    let mut response = BLUETOOTH_AUTHENTICATE_RESPONSE {
        bthAddressRemote: params.deviceInfo.Address,
        authMethod: params.authenticationMethod,
        ..BLUETOOTH_AUTHENTICATE_RESPONSE::default()
    };
    if params.authenticationMethod == BLUETOOTH_AUTHENTICATION_METHOD_LEGACY {
        let mut pin = BLUETOOTH_PIN_INFO::default();
        pin.pin[..6].copy_from_slice(&ctx.pin);
        pin.pinLength = 6;
        response.Anonymous.pinInfo = pin;
    } else {
        response.negativeResponse = 1;
    }
    // SAFETY: the radio handle is open; `response` is valid for the call.
    let code = unsafe { BluetoothSendAuthenticationResponseEx(ctx.radio, &raw const response) };
    ctx.response_code.store(code, Ordering::SeqCst);
    1
}

impl BluetoothApi for Win32Bluetooth {
    fn host_address(&mut self) -> Result<BtAddress, BtError> {
        let mut info = BLUETOOTH_RADIO_INFO {
            dwSize: size_of_u32::<BLUETOOTH_RADIO_INFO>(),
            ..BLUETOOTH_RADIO_INFO::default()
        };
        // SAFETY: `self.radio` is open; `info` is valid and sized.
        let code = unsafe { BluetoothGetRadioInfo(self.radio, &raw mut info) };
        check("BluetoothGetRadioInfo", code).map_err(|mut e| {
            e.kind = BtErrorKind::NoAdapter;
            e
        })?;
        Ok(from_win_address(info.address))
    }

    fn scan(&mut self, inquiry: std::time::Duration) -> Result<Vec<FoundDevice>, BtError> {
        let params = BLUETOOTH_DEVICE_SEARCH_PARAMS {
            dwSize: size_of_u32::<BLUETOOTH_DEVICE_SEARCH_PARAMS>(),
            fReturnAuthenticated: 1,
            fReturnRemembered: 1,
            fReturnUnknown: 1,
            fReturnConnected: 1,
            fIssueInquiry: 1,
            cTimeoutMultiplier: win32_data::inquiry_units(inquiry),
            hRadio: self.radio,
        };
        let mut info = BLUETOOTH_DEVICE_INFO {
            dwSize: size_of_u32::<BLUETOOTH_DEVICE_INFO>(),
            ..BLUETOOTH_DEVICE_INFO::default()
        };
        // SAFETY: `params` and `info` are valid and sized; the call blocks for
        // the inquiry.
        let find = unsafe { BluetoothFindFirstDevice(&raw const params, &raw mut info) };
        if find.is_null() {
            // SAFETY: no precondition.
            let code = unsafe { GetLastError() };
            return if code == ERROR_NO_MORE_ITEMS {
                Ok(Vec::new())
            } else {
                Err(win32_data::error("BluetoothFindFirstDevice", code))
            };
        }
        let mut devices = vec![found_device(&info)];
        loop {
            info = BLUETOOTH_DEVICE_INFO {
                dwSize: size_of_u32::<BLUETOOTH_DEVICE_INFO>(),
                ..BLUETOOTH_DEVICE_INFO::default()
            };
            // SAFETY: `find` is a valid search handle; `info` is valid and sized.
            if unsafe { BluetoothFindNextDevice(find, &raw mut info) } == 0 {
                break;
            }
            devices.push(found_device(&info));
        }
        // SAFETY: `find` is valid and closed once.
        unsafe { BluetoothFindDeviceClose(find) };
        Ok(devices)
    }

    fn remove_device(&mut self, address: BtAddress) -> Result<(), BtError> {
        let address = win_address(address);
        // SAFETY: `address` is valid for the call.
        let code = unsafe { BluetoothRemoveDevice(&raw const address) };
        check("BluetoothRemoveDevice", code)
    }

    fn authenticate(&mut self, device: &FoundDevice, pin: [u8; 6]) -> Result<(), BtError> {
        let mut info = self.device_info(device.address)?;
        let context = AuthContext {
            radio: self.radio,
            pin,
            response_code: AtomicU32::new(ERROR_SUCCESS),
            method: AtomicI32::new(0),
        };
        let mut registration: isize = 0;
        // SAFETY: `info` and `context` live until the registration is removed
        // below; the callback only reads `context` through atomics.
        let code = unsafe {
            BluetoothRegisterForAuthenticationEx(
                &raw const info,
                &raw mut registration,
                Some(auth_callback),
                (&raw const context).cast::<c_void>(),
            )
        };
        check("BluetoothRegisterForAuthenticationEx", code)?;
        // SAFETY: `self.radio` is open and `info` is valid; no out-of-band data.
        let code = unsafe {
            BluetoothAuthenticateDeviceEx(
                std::ptr::null_mut(),
                self.radio,
                &raw mut info,
                std::ptr::null(),
                MITMProtectionNotRequired,
            )
        };
        // SAFETY: `registration` came from the successful call above.
        unsafe { BluetoothUnregisterAuthentication(registration) };

        match code {
            // ERROR_NO_MORE_ITEMS: the device is already authenticated.
            ERROR_SUCCESS | ERROR_NO_MORE_ITEMS => Ok(()),
            _ => {
                let mut error = win32_data::error("BluetoothAuthenticateDeviceEx", code);
                let method = context.method.load(Ordering::SeqCst);
                if method != 0 && method != BLUETOOTH_AUTHENTICATION_METHOD_LEGACY {
                    // The board asked for a method other than legacy PIN.
                    error.kind = BtErrorKind::AuthenticationRejected;
                }
                Err(error)
            }
        }
    }

    fn enable_hid_service(&mut self, device: &FoundDevice) -> Result<(), BtError> {
        let info = self.device_info(device.address)?;
        let (data1, data2, data3, data4) = win32_data::HID_SERVICE_UUID;
        let service = GUID {
            data1,
            data2,
            data3,
            data4,
        };
        // SAFETY: `self.radio` is open; `info` and `service` are valid.
        let code = unsafe {
            BluetoothSetServiceState(
                self.radio,
                &raw const info,
                &raw const service,
                BLUETOOTH_SERVICE_ENABLE,
            )
        };
        check("BluetoothSetServiceState", code)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses_round_trip_through_win32() {
        let address = BtAddress([0x11, 0x22, 0x33, 0x44, 0x55, 0x66]);
        let win = win_address(address);
        // SAFETY: test reads the byte view of a value it just built.
        let bytes = unsafe { win.Anonymous.rgBytes };
        assert_eq!(bytes, [0x66, 0x55, 0x44, 0x33, 0x22, 0x11]);
        assert_eq!(from_win_address(win), address);
    }

    #[test]
    fn device_info_converts_to_found_device() {
        let mut info = BLUETOOTH_DEVICE_INFO {
            Address: win_address(BtAddress([1, 2, 3, 4, 5, 6])),
            fConnected: 1,
            fRemembered: 0,
            fAuthenticated: 1,
            ..BLUETOOTH_DEVICE_INFO::default()
        };
        for (slot, c) in info
            .szName
            .iter_mut()
            .zip("Nintendo RVL-WBC-01".encode_utf16())
        {
            *slot = c;
        }
        let found = found_device(&info);
        assert_eq!(found.address, BtAddress([1, 2, 3, 4, 5, 6]));
        assert_eq!(found.name, "Nintendo RVL-WBC-01");
        assert!(found.connected && !found.remembered && found.authenticated);
    }

    #[test]
    fn opening_the_radio_never_panics() {
        // CI runners have no Bluetooth radio: expect NoAdapter there.
        match Win32Bluetooth::open_first_radio() {
            Ok(mut bt) => assert!(bt.host_address().is_ok()),
            Err(err) => assert_eq!(err.kind, BtErrorKind::NoAdapter),
        }
    }
}
