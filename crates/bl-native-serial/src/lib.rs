//! Serial ports for the BalanceLab Link (spec §6.5, issue #15).
//!
//! The crate lists serial ports, opens one at the Link's 921600 baud, 8N1
//! (`docs/link/serial-protocol.md` §1), and moves bytes both ways. It does not
//! decode the Link framing: the TypeScript Link session does, with the codec
//! that the firmware shares through the test vectors, so the protocol has one
//! host implementation (architecture invariant 2).

use std::io::{ErrorKind, Read, Write};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread::JoinHandle;
use std::time::Duration;

pub use serialport::SerialPort;

/// Serial speed of the Link.
pub const LINK_BAUD_RATE: u32 = 921_600;

/// Speed passed when the system refuses to set a speed on a pseudo-terminal (macOS).
/// `serialport` documents 0 as "do not set a speed": on macOS it then skips the
/// IOSSIOSPEED ioctl, which it otherwise issues for every speed above 0.
const PTY_FALLBACK_BAUD_RATE: u32 = 0;

/// What [`ByteSink::notice`] receives when the fallback is used.
pub const PTY_FALLBACK_NOTICE: &str = "the port refused 921600 baud (ENOTTY), as a \
    pseudo-terminal does: opened without setting a speed. On a real Link adapter, \
    the Link will not answer.";

/// ENOTTY, the same number on Linux and macOS.
const ENOTTY: i32 = 25;

/// How long one read waits before it checks whether the port is closing.
const READ_TIMEOUT: Duration = Duration::from_millis(50);

/// USB-to-UART bridges found on original-ESP32 boards, by USB vendor and product
/// ID: the chip makers' published IDs (Silicon Labs `CP210x`, WCH `CH340` and `CH9102`,
/// FTDI). The same list as `LINK_USB_BRIDGES` in `packages/transport`.
pub const LINK_USB_BRIDGES: [(u16, u16, &str); 7] = [
    (0x10c4, 0xea60, "CP210x"),
    (0x1a86, 0x7523, "CH340"),
    (0x1a86, 0x55d4, "CH9102"),
    (0x0403, 0x6001, "FT232R"),
    (0x0403, 0x6010, "FT2232"),
    (0x0403, 0x6014, "FT232H"),
    (0x0403, 0x6015, "FT231X"),
];

/// The bridge chip of a USB serial port, when it is a known one.
#[must_use]
pub fn bridge_chip(vendor_id: u16, product_id: u16) -> Option<&'static str> {
    LINK_USB_BRIDGES
        .iter()
        .find(|(v, p, _)| *v == vendor_id && *p == product_id)
        .map(|(_, _, chip)| *chip)
}

/// One serial port of the system.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PortInfo {
    /// What to pass to [`LinkPort::open`]: `COM5`, `/dev/cu.usbserial-110`, `/dev/ttyUSB0`.
    pub path: String,
    /// USB vendor ID, for a USB port.
    pub usb_vendor_id: Option<u16>,
    /// USB product ID, for a USB port.
    pub usb_product_id: Option<u16>,
    /// USB product string, when the system gives it.
    pub product: Option<String>,
    /// The known USB-to-UART bridge, when it is one (a likely Link).
    pub bridge: Option<&'static str>,
}

/// Why a serial operation failed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SerialErrorKind {
    /// No such port: unplugged, or a wrong path.
    NotFound,
    /// The port is open in another program, or access is denied.
    Busy,
    /// Any other I/O error.
    Io,
}

/// A serial error, with a message for diagnostics.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SerialError {
    /// What kind of failure it was, for the remedy shown to the user.
    pub kind: SerialErrorKind,
    /// The system's message.
    pub message: String,
}

impl std::fmt::Display for SerialError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for SerialError {}

impl From<serialport::Error> for SerialError {
    fn from(error: serialport::Error) -> Self {
        let kind = match error.kind {
            serialport::ErrorKind::NoDevice => SerialErrorKind::NotFound,
            serialport::ErrorKind::Io(io) => io_kind(io),
            _ => SerialErrorKind::Io,
        };
        Self {
            kind,
            message: error.description,
        }
    }
}

impl From<std::io::Error> for SerialError {
    fn from(error: std::io::Error) -> Self {
        Self {
            kind: io_kind(error.kind()),
            message: error.to_string(),
        }
    }
}

fn io_kind(kind: ErrorKind) -> SerialErrorKind {
    match kind {
        ErrorKind::NotFound => SerialErrorKind::NotFound,
        ErrorKind::PermissionDenied | ErrorKind::ResourceBusy => SerialErrorKind::Busy,
        _ => SerialErrorKind::Io,
    }
}

/// Lists the serial ports, the known USB-to-UART bridges first.
///
/// # Errors
/// When the system cannot enumerate its ports.
pub fn list_ports() -> Result<Vec<PortInfo>, SerialError> {
    let mut ports: Vec<PortInfo> = serialport::available_ports()?
        .into_iter()
        .map(|p| match p.port_type {
            serialport::SerialPortType::UsbPort(usb) => PortInfo {
                path: p.port_name,
                usb_vendor_id: Some(usb.vid),
                usb_product_id: Some(usb.pid),
                product: usb.product,
                bridge: bridge_chip(usb.vid, usb.pid),
            },
            _ => PortInfo {
                path: p.port_name,
                usb_vendor_id: None,
                usb_product_id: None,
                product: None,
                bridge: None,
            },
        })
        .collect();
    sort_ports(&mut ports);
    Ok(ports)
}

/// Known bridges first, then other USB ports, then the rest; by path within each group.
fn sort_ports(ports: &mut [PortInfo]) {
    ports.sort_by(|a, b| {
        let rank = |p: &PortInfo| match (p.bridge, p.usb_vendor_id) {
            (Some(_), _) => 0,
            (None, Some(_)) => 1,
            (None, None) => 2,
        };
        rank(a).cmp(&rank(b)).then_with(|| a.path.cmp(&b.path))
    });
}

fn open_port(path: &str, baud: u32) -> Result<Box<dyn SerialPort>, serialport::Error> {
    serialport::new(path, baud)
        .data_bits(serialport::DataBits::Eight)
        .parity(serialport::Parity::None)
        .stop_bits(serialport::StopBits::One)
        .flow_control(serialport::FlowControl::None)
        .timeout(READ_TIMEOUT)
        .open()
}

/// `serialport` words errno with nix's text, not the system's `strerror`.
const ENOTTY_NIX_TEXT: &str = "Not a typewriter";

/// Whether an open failed with ENOTTY. `serialport` reports it with nix's text
/// ("Not a typewriter"); the system's own text ("Inappropriate ioctl for device")
/// is accepted too.
fn is_not_a_tty(error: &serialport::Error) -> bool {
    let system = std::io::Error::from_raw_os_error(ENOTTY).to_string();
    let system = system.split(" (os error").next().unwrap_or_default();
    error.description.starts_with(ENOTTY_NIX_TEXT)
        || (!system.is_empty() && error.description.starts_with(system))
}

/// Where a [`LinkPort`] delivers what it reads. Called from the port's reader thread.
pub trait ByteSink: Send + 'static {
    /// Bytes read from the Link, in whatever chunks the system returns.
    fn data(&self, bytes: &[u8]);
    /// The port failed while open (unplugged, I/O error). Not called after `close`.
    fn lost(&self, error: SerialError);
    /// A note about how the port was set up, for diagnostics. Called from `open`.
    fn notice(&self, _text: &str) {}
}

/// An open serial port to a Link, with a reader thread.
pub struct LinkPort {
    writer: Box<dyn SerialPort>,
    closing: Arc<AtomicBool>,
    reader: Option<JoinHandle<()>>,
}

impl LinkPort {
    /// Opens `path` at 921600 baud, 8N1, no flow control, and starts reading.
    ///
    /// # Errors
    /// When the port does not exist, is busy, or cannot be configured.
    pub fn open(path: &str, sink: impl ByteSink) -> Result<Self, SerialError> {
        let writer = match open_port(path, LINK_BAUD_RATE) {
            // macOS sets 921600 baud with the IOSSIOSPEED ioctl, which a pseudo-terminal
            // (the virtual Link, docs/link/virtual-link.md) refuses with ENOTTY. A pty
            // has no line speed, so opening it without setting one does the same job.
            // A real USB serial port never takes this path.
            Err(e) if is_not_a_tty(&e) => {
                let port = open_port(path, PTY_FALLBACK_BAUD_RATE)?;
                // Expected for the virtual Link; a real adapter here would explain a
                // failed HELLO, so say so in the session diagnostics.
                sink.notice(PTY_FALLBACK_NOTICE);
                port
            }
            other => other?,
        };
        let reader_port = writer.try_clone()?;
        let closing = Arc::new(AtomicBool::new(false));
        let flag = Arc::clone(&closing);
        let reader = std::thread::Builder::new()
            .name(format!("link-serial {path}"))
            .spawn(move || read_loop(reader_port, &flag, &sink))?;
        Ok(Self {
            writer,
            closing,
            reader: Some(reader),
        })
    }

    /// Writes every byte.
    ///
    /// # Errors
    /// When the port fails (for example, the Link was unplugged).
    pub fn write(&mut self, bytes: &[u8]) -> Result<(), SerialError> {
        self.writer.write_all(bytes)?;
        self.writer.flush()?;
        Ok(())
    }

    /// Stops the reader and closes the port.
    pub fn close(mut self) {
        self.stop();
    }

    fn stop(&mut self) {
        self.closing.store(true, Ordering::SeqCst);
        if let Some(reader) = self.reader.take() {
            // The reader wakes up within READ_TIMEOUT; a panic there is not ours to rethrow.
            let _ = reader.join();
        }
    }
}

impl Drop for LinkPort {
    fn drop(&mut self) {
        self.stop();
    }
}

fn read_loop(mut port: Box<dyn SerialPort>, closing: &AtomicBool, sink: &impl ByteSink) {
    let mut buf = [0_u8; 4096];
    while !closing.load(Ordering::SeqCst) {
        match port.read(&mut buf) {
            Ok(0) => {}
            Ok(n) => sink.data(&buf[..n]),
            Err(e) if matches!(e.kind(), ErrorKind::TimedOut | ErrorKind::Interrupted) => {}
            Err(e) => {
                if !closing.load(Ordering::SeqCst) {
                    sink.lost(e.into());
                }
                return;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn port(path: &str, vid: Option<u16>, bridge: Option<&'static str>) -> PortInfo {
        PortInfo {
            path: path.into(),
            usb_vendor_id: vid,
            usb_product_id: vid,
            product: None,
            bridge,
        }
    }

    #[test]
    fn knows_the_usb_bridges_of_esp32_boards() {
        assert_eq!(bridge_chip(0x1a86, 0x7523), Some("CH340"));
        assert_eq!(bridge_chip(0x10c4, 0xea60), Some("CP210x"));
        assert_eq!(bridge_chip(0x1a86, 0x55d4), Some("CH9102"));
        assert_eq!(bridge_chip(0x0403, 0x6001), Some("FT232R"));
        assert_eq!(bridge_chip(0x2341, 0x0043), None);
    }

    #[test]
    fn lists_known_bridges_first() {
        let mut ports = vec![
            port("/dev/ttyS0", None, None),
            port("/dev/ttyACM0", Some(0x2341), None),
            port("/dev/ttyUSB1", Some(0x1a86), Some("CH340")),
            port("/dev/ttyUSB0", Some(0x10c4), Some("CP210x")),
        ];
        sort_ports(&mut ports);
        let paths: Vec<&str> = ports.iter().map(|p| p.path.as_str()).collect();
        assert_eq!(
            paths,
            ["/dev/ttyUSB0", "/dev/ttyUSB1", "/dev/ttyACM0", "/dev/ttyS0"]
        );
    }

    #[test]
    fn recognises_enotty() {
        // The exact error `serialport` returned on macOS CI for a pty (nix's errno text).
        let from_nix = serialport::Error::new(
            serialport::ErrorKind::Io(ErrorKind::Other),
            "Not a typewriter",
        );
        assert!(is_not_a_tty(&from_nix));
        // The system's own wording, in case an error comes through std::io instead.
        let text = std::io::Error::from_raw_os_error(ENOTTY).to_string();
        let from_std = serialport::Error::new(serialport::ErrorKind::Io(ErrorKind::Other), text);
        assert!(is_not_a_tty(&from_std));
        let other = serialport::Error::new(serialport::ErrorKind::NoDevice, "No such file");
        assert!(!is_not_a_tty(&other));
    }

    #[test]
    fn a_missing_port_is_not_found() {
        struct Nothing;
        impl ByteSink for Nothing {
            fn data(&self, _: &[u8]) {}
            fn lost(&self, _: SerialError) {}
        }
        let error = LinkPort::open("/dev/balancelab-no-such-port", Nothing)
            .err()
            .map(|e| e.kind);
        assert!(matches!(
            error,
            Some(SerialErrorKind::NotFound | SerialErrorKind::Io)
        ));
    }
}
