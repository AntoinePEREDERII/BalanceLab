//! Link serial ports behind the `transport_*` commands, kind `link-serial` (issue #15).
//!
//! The native side only moves bytes: the TypeScript Link session frames and parses
//! them (architecture invariant 2), so the events carry raw serial chunks.

use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};

use bl_native_serial::{ByteSink, LinkPort, PortInfo, SerialError, SerialErrorKind};
use serde::Serialize;

use crate::bluetooth::EventSink;
use crate::error::NativeError;

/// Transport kind of the Link on the desktop (spec §6.3).
pub const LINK_SERIAL: &str = "link-serial";

/// One serial port, as `transport_list` returns it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransportEntry {
    /// Always `link-serial`.
    pub kind: &'static str,
    /// The port path, to pass to `transport_open`.
    pub id: String,
    /// What to show: the USB product string, else the path.
    pub label: String,
    /// USB vendor ID, for a USB port.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub usb_vendor_id: Option<u16>,
    /// USB product ID, for a USB port.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub usb_product_id: Option<u16>,
    /// The known USB-to-UART bridge (`CP210x`, `CH340`…): a likely Link.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bridge: Option<&'static str>,
}

impl From<PortInfo> for TransportEntry {
    fn from(p: PortInfo) -> Self {
        Self {
            kind: LINK_SERIAL,
            label: p.product.clone().unwrap_or_else(|| p.path.clone()),
            id: p.path,
            usb_vendor_id: p.usb_vendor_id,
            usb_product_id: p.usb_product_id,
            bridge: p.bridge,
        }
    }
}

/// One event of an open Link port, on the `transport_open` channel.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum SerialEvent {
    /// Bytes read from the Link.
    Data {
        /// The serial bytes, framing included.
        bytes: Vec<u8>,
    },
    /// The port failed: the Link was unplugged, or an I/O error.
    Lost {
        /// Why.
        error: NativeError,
    },
    /// A note about how the port was set up, for the session diagnostics.
    Notice {
        /// The note, in English.
        message: String,
    },
}

struct Sink<S>(S);

impl<S: EventSink<SerialEvent>> ByteSink for Sink<S> {
    fn data(&self, bytes: &[u8]) {
        self.0.emit(SerialEvent::Data {
            bytes: bytes.to_vec(),
        });
    }

    fn lost(&self, error: SerialError) {
        self.0.emit(SerialEvent::Lost {
            error: NativeError::from_serial("transport_open", &error),
        });
    }

    fn notice(&self, text: &str) {
        self.0.emit(SerialEvent::Notice {
            message: text.to_owned(),
        });
    }
}

/// The open Link ports, by path.
#[derive(Default)]
pub struct SerialState {
    open: Mutex<HashMap<String, LinkPort>>,
}

impl SerialState {
    fn lock(
        &self,
        command: &'static str,
    ) -> Result<MutexGuard<'_, HashMap<String, LinkPort>>, NativeError> {
        self.open
            .lock()
            .map_err(|_| NativeError::invalid(command, "the serial registry is unusable"))
    }

    /// Opens `path` and streams its bytes to `events`.
    ///
    /// # Errors
    /// The port is already open here, or the system refused it.
    pub fn open(&self, path: &str, events: impl EventSink<SerialEvent>) -> Result<(), NativeError> {
        let mut open = self.lock("transport_open")?;
        if open.contains_key(path) {
            return Err(NativeError::invalid(
                "transport_open",
                format!("{path} is already open"),
            ));
        }
        let port = LinkPort::open(path, Sink(events))
            .map_err(|e| NativeError::from_serial("transport_open", &e))?;
        open.insert(path.to_owned(), port);
        Ok(())
    }

    /// Whether `id` is an open Link port.
    #[must_use]
    pub fn contains(&self, id: &str) -> bool {
        self.lock("transport_send")
            .is_ok_and(|open| open.contains_key(id))
    }

    /// Writes raw serial bytes (Link frames) to an open port.
    ///
    /// # Errors
    /// `id` is not open, or the write failed.
    pub fn write(&self, id: &str, bytes: &[u8]) -> Result<(), NativeError> {
        let mut open = self.lock("transport_send")?;
        let port = open
            .get_mut(id)
            .ok_or_else(|| NativeError::invalid("transport_send", format!("{id} is not open")))?;
        port.write(bytes)
            .map_err(|e| NativeError::from_serial("transport_send", &e))
    }

    /// Closes a port. Returns whether it was open here.
    ///
    /// # Errors
    /// Only when the registry is unusable.
    pub fn close(&self, id: &str) -> Result<bool, NativeError> {
        let port = self.lock("transport_close")?.remove(id);
        let was_open = port.is_some();
        if let Some(port) = port {
            port.close();
        }
        Ok(was_open)
    }
}

/// The serial ports, known Link bridges first.
///
/// # Errors
/// When the system cannot enumerate its ports.
pub fn list() -> Result<Vec<TransportEntry>, NativeError> {
    bl_native_serial::list_ports()
        .map(|ports| ports.into_iter().map(TransportEntry::from).collect())
        .map_err(|e| NativeError::from_serial("transport_list", &e))
}

/// The remedy key the UI shows for a serial error (spec §11).
#[must_use]
pub fn remedy(kind: SerialErrorKind) -> &'static str {
    match kind {
        SerialErrorKind::NotFound => "plugInLink",
        SerialErrorKind::Busy => "closeOtherApp",
        SerialErrorKind::Io => "replugLink",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;

    #[derive(Clone, Default)]
    struct Events(Arc<Mutex<Vec<SerialEvent>>>);

    impl EventSink<SerialEvent> for Events {
        fn emit(&self, event: SerialEvent) {
            if let Ok(mut v) = self.0.lock() {
                v.push(event);
            }
        }
    }

    #[test]
    fn lists_ports_for_the_ui() {
        let entry = TransportEntry::from(PortInfo {
            path: "/dev/ttyUSB0".into(),
            usb_vendor_id: Some(0x1a86),
            usb_product_id: Some(0x7523),
            product: Some("USB Serial".into()),
            bridge: Some("CH340"),
        });
        assert_eq!(
            serde_json::to_value(&entry).unwrap_or_default(),
            serde_json::json!({
                "kind": "link-serial",
                "id": "/dev/ttyUSB0",
                "label": "USB Serial",
                "usbVendorId": 0x1a86,
                "usbProductId": 0x7523,
                "bridge": "CH340"
            })
        );
    }

    #[test]
    fn events_serialise_as_the_ui_expects() {
        let data = SerialEvent::Data {
            bytes: vec![0x03, 0x81, 0x00],
        };
        assert_eq!(
            serde_json::to_value(&data).unwrap_or_default(),
            serde_json::json!({"type": "data", "bytes": [3, 129, 0]})
        );
        let error = SerialError {
            kind: SerialErrorKind::Io,
            message: "device lost".into(),
        };
        let lost = SerialEvent::Lost {
            error: NativeError::from_serial("transport_open", &error),
        };
        assert_eq!(
            serde_json::to_value(&lost).unwrap_or_default(),
            serde_json::json!({"type": "lost", "error": {
                "kind": "serial", "command": "transport_open", "remedy": "replugLink",
                "message": "device lost"
            }})
        );
    }

    #[test]
    fn port_notices_reach_the_ui() {
        let events = Events::default();
        Sink(events.clone()).notice("opened without setting a speed");
        let sent = events.0.lock().map(|v| v.clone()).unwrap_or_default();
        assert_eq!(
            sent.iter()
                .map(|e| serde_json::to_value(e).unwrap_or_default())
                .collect::<Vec<_>>(),
            [serde_json::json!({"type": "notice", "message": "opened without setting a speed"})]
        );
    }

    #[test]
    fn unknown_ports_are_refused_or_ignored() {
        let state = SerialState::default();
        assert!(!state.contains("/dev/x"));
        assert!(matches!(
            state.write("/dev/x", &[0]),
            Err(NativeError::InvalidArgument { .. })
        ));
        assert_eq!(state.close("/dev/x"), Ok(false));
        let opened = state.open("/dev/balancelab-no-such-port", Events::default());
        assert!(matches!(opened, Err(NativeError::Serial { .. })));
    }
}
