//! Device enumeration and opening on hidapi.

use std::ffi::CString;

use hidapi::{HidApi, HidDevice};

use crate::device::HidHandle;
use crate::error::HidError;
use crate::ids::{self, DeviceMatch};

/// A HID device seen during enumeration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HidDeviceInfo {
    /// OS path used to open the device.
    pub path: String,
    /// Vendor ID.
    pub vendor_id: u16,
    /// Product ID.
    pub product_id: u16,
    /// Product string, when the OS exposes one.
    pub product: Option<String>,
    /// What the device is (PRT-02, PRT-03).
    pub kind: DeviceMatch,
}

/// Lists and opens HID devices. [`HidapiBackend`] is the real one.
pub trait HidBackend {
    /// The handle type of an open device.
    type Handle: HidHandle;

    /// Lists the devices with the board's VID/PID (PRT-03), board candidates
    /// first.
    ///
    /// # Errors
    /// [`HidError::Init`] when enumeration fails.
    fn list_boards(&mut self) -> Result<Vec<HidDeviceInfo>, HidError>;

    /// Opens a device by its path.
    ///
    /// # Errors
    /// [`HidError::Open`] when the device cannot be opened.
    fn open(&mut self, path: &str) -> Result<Self::Handle, HidError>;
}

/// Sorts devices so that confirmed boards come first, then unconfirmed
/// candidates, then Wii Remotes; other devices are dropped.
#[must_use]
pub fn rank_devices(mut devices: Vec<HidDeviceInfo>) -> Vec<HidDeviceInfo> {
    devices.retain(|d| d.kind != DeviceMatch::Other);
    devices.sort_by_key(|d| match d.kind {
        DeviceMatch::Board => 0,
        DeviceMatch::Unconfirmed => 1,
        DeviceMatch::WiiRemote | DeviceMatch::Other => 2,
    });
    devices
}

/// The path to open for the board: the first confirmed board, else the first
/// unconfirmed candidate (PRT-02, PRT-03). Wii Remotes are never chosen. One
/// board at a time is supported.
#[must_use]
pub fn board_path(devices: &[HidDeviceInfo]) -> Option<&str> {
    devices
        .iter()
        .find(|d| d.kind == DeviceMatch::Board)
        .or_else(|| devices.iter().find(|d| d.kind == DeviceMatch::Unconfirmed))
        .map(|d| d.path.as_str())
}

/// The real backend on hidapi.
pub struct HidapiBackend {
    api: HidApi,
}

impl std::fmt::Debug for HidapiBackend {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("HidapiBackend").finish_non_exhaustive()
    }
}

impl HidapiBackend {
    /// Starts hidapi.
    ///
    /// # Errors
    /// [`HidError::Init`] when hidapi cannot start.
    pub fn new() -> Result<Self, HidError> {
        let api = HidApi::new().map_err(|e| HidError::Init(e.to_string()))?;
        Ok(Self { api })
    }
}

impl HidBackend for HidapiBackend {
    type Handle = HidapiHandle;

    fn list_boards(&mut self) -> Result<Vec<HidDeviceInfo>, HidError> {
        self.api
            .reset_devices()
            .map_err(|e| HidError::Init(e.to_string()))?;
        self.api
            .add_devices(ids::VENDOR_ID, ids::PRODUCT_ID)
            .map_err(|e| HidError::Init(e.to_string()))?;
        let devices = self
            .api
            .device_list()
            .map(|d| HidDeviceInfo {
                path: d.path().to_string_lossy().into_owned(),
                vendor_id: d.vendor_id(),
                product_id: d.product_id(),
                product: d.product_string().map(str::to_owned),
                kind: ids::classify(d.vendor_id(), d.product_id(), d.product_string()),
            })
            .collect();
        Ok(rank_devices(devices))
    }

    fn open(&mut self, path: &str) -> Result<HidapiHandle, HidError> {
        let c_path = CString::new(path).map_err(|e| HidError::Open(e.to_string()))?;
        let device = self
            .api
            .open_path(&c_path)
            .map_err(|e| HidError::Open(e.to_string()))?;
        Ok(HidapiHandle { device })
    }
}

/// An open hidapi device.
pub struct HidapiHandle {
    device: HidDevice,
}

impl std::fmt::Debug for HidapiHandle {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("HidapiHandle").finish_non_exhaustive()
    }
}

impl HidHandle for HidapiHandle {
    fn read_timeout(&mut self, buf: &mut [u8], timeout_ms: i32) -> Result<usize, String> {
        self.device
            .read_timeout(buf, timeout_ms)
            .map_err(|e| e.to_string())
    }

    fn write(&mut self, data: &[u8]) -> Result<(), String> {
        // hidapi pads the buffer to the device's output report length.
        self.device
            .write(data)
            .map(|_| ())
            .map_err(|e| e.to_string())
    }

    fn send_output_report(&mut self, data: &[u8]) -> Result<(), String> {
        self.device
            .send_output_report(data)
            .map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn info(path: &str, kind: DeviceMatch) -> HidDeviceInfo {
        HidDeviceInfo {
            path: path.to_owned(),
            vendor_id: ids::VENDOR_ID,
            product_id: ids::PRODUCT_ID,
            product: None,
            kind,
        }
    }

    #[test]
    fn boards_come_first_and_other_devices_are_dropped() {
        let ranked = rank_devices(vec![
            info("remote", DeviceMatch::WiiRemote),
            info("other", DeviceMatch::Other),
            info("maybe", DeviceMatch::Unconfirmed),
            info("board", DeviceMatch::Board),
        ]);
        let paths: Vec<&str> = ranked.iter().map(|d| d.path.as_str()).collect();
        assert_eq!(paths, vec!["board", "maybe", "remote"]);
    }

    #[test]
    fn board_path_prefers_a_confirmed_board_and_never_a_wii_remote() {
        let unconfirmed = info("maybe", DeviceMatch::Unconfirmed);
        let board = info("board", DeviceMatch::Board);
        let remote = info("remote", DeviceMatch::WiiRemote);
        assert_eq!(
            board_path(&[remote.clone(), unconfirmed.clone(), board]),
            Some("board")
        );
        assert_eq!(board_path(&[remote.clone(), unconfirmed]), Some("maybe"));
        assert_eq!(board_path(&[remote]), None);
        assert_eq!(board_path(&[]), None);
    }

    #[test]
    fn hidapi_backend_starts_and_lists_without_a_board() {
        // CI machines have no board: the list is empty, or hidapi is
        // unavailable in a sandbox. Neither may panic.
        if let Ok(mut backend) = HidapiBackend::new() {
            let listed = backend.list_boards();
            if let Ok(devices) = listed {
                assert!(
                    devices
                        .iter()
                        .all(|d| d.kind.is_candidate() || d.kind == DeviceMatch::WiiRemote)
                );
            }
            assert!(matches!(
                backend.open("/no/such/device"),
                Err(HidError::Open(_))
            ));
            assert!(format!("{backend:?}").contains("HidapiBackend"));
        }
    }
}
