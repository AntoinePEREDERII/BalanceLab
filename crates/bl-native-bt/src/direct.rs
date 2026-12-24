//! Platform-neutral pieces of Bluetooth direct: constants, framing, settings and
//! errors. Addresses and the pairing PIN are shared with the Windows path
//! ([`crate::BtAddress`], [`crate::pairing_pin`]).
//!
//! The OS modules (`macos`, later `windows` and `linux`) only move bytes. Everything
//! here is pure and tested on every OS.

use std::fmt;
use std::time::Instant;

use crate::address::AddressError;
use crate::error::Remedy;
use crate::pin::PinSource;

/// L2CAP PSM of the HID control channel (PRT-21).
pub const PSM_CONTROL: u16 = 0x11;
/// L2CAP PSM of the HID interrupt channel, which carries input and output reports (PRT-21).
pub const PSM_INTERRUPT: u16 = 0x13;

pub use crate::pairing::BOARD_NAME;

/// Transaction header byte before an input report on the air (PRT-21).
pub const HEADER_INPUT: u8 = 0xA1;
/// Transaction header byte before an output report on the air (PRT-21).
pub const HEADER_OUTPUT: u8 = 0xA2;

/// Whether a Bluetooth name is the board's (PRT-02).
///
/// Surrounding whitespace is ignored; the comparison is otherwise exact, so a Wii
/// Remote (`Nintendo RVL-CNT-01`) does not match.
#[must_use]
pub fn is_board_name(name: &str) -> bool {
    name.trim() == BOARD_NAME
}

/// Removes the `0xA1` header from a packet read on the interrupt channel, giving the
/// `RawReport` bytes: report ID, then payload (PRT-21, spec §6.3).
///
/// # Errors
///
/// [`DirectError::Framing`] when the packet is empty, has no report ID, or does not start
/// with `0xA1`.
pub fn strip_input_header(packet: &[u8]) -> Result<&[u8], DirectError> {
    match packet {
        [HEADER_INPUT, report @ ..] if !report.is_empty() => Ok(report),
        [HEADER_INPUT] => Err(DirectError::Framing("input packet has no report ID".into())),
        [] => Err(DirectError::Framing("empty input packet".into())),
        [other, ..] => Err(DirectError::Framing(format!(
            "input packet starts with {other:#04x}, expected {HEADER_INPUT:#04x}"
        ))),
    }
}

/// Prefixes an output report (report ID, then payload) with `0xA2` for the interrupt
/// channel (PRT-21).
///
/// # Errors
///
/// [`DirectError::Framing`] when the report is empty.
pub fn frame_output(report: &[u8]) -> Result<Vec<u8>, DirectError> {
    if report.is_empty() {
        return Err(DirectError::Framing("empty output report".into()));
    }
    let mut packet = Vec::with_capacity(report.len() + 1);
    packet.push(HEADER_OUTPUT);
    packet.extend_from_slice(report);
    Ok(packet)
}

/// Where a report's timestamp was taken (spec §6.3).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ReportClock {
    /// Taken in the native layer, when the OS handed the packet over.
    Native,
}

/// One input report, as the TypeScript `RawReport` of spec §6.3 expects it.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RawReport {
    /// Report ID, then payload, without the `0xA1` header.
    pub bytes: Vec<u8>,
    /// Monotonic time in microseconds since the connection opened.
    pub t_us: u64,
    /// Where `t_us` was taken.
    pub clock: ReportClock,
}

/// Monotonic microsecond clock started when a connection opens.
#[derive(Clone, Copy, Debug)]
pub struct SessionClock {
    start: Instant,
}

impl SessionClock {
    /// Starts the clock now.
    #[must_use]
    pub fn start() -> Self {
        Self {
            start: Instant::now(),
        }
    }

    /// A clock with a given origin, so that every open of an app run shares one
    /// time base.
    #[must_use]
    pub fn with_origin(start: Instant) -> Self {
        Self { start }
    }

    /// Microseconds since the start, saturating at `u64::MAX`.
    #[must_use]
    pub fn now_us(&self) -> u64 {
        u64::try_from(self.start.elapsed().as_micros()).unwrap_or(u64::MAX)
    }

    /// Builds a [`RawReport`] from a packet read on the interrupt channel.
    ///
    /// # Errors
    ///
    /// As [`strip_input_header`].
    pub fn report(&self, packet: &[u8]) -> Result<RawReport, DirectError> {
        let t_us = self.now_us();
        Ok(RawReport {
            bytes: strip_input_header(packet)?.to_vec(),
            t_us,
            clock: ReportClock::Native,
        })
    }
}

/// Settings of the experimental macOS Bluetooth direct path (issue #19, ADR-0005).
///
/// **Off by default.** Every macOS entry point refuses to touch the Bluetooth stack
/// until `enabled` is true.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct MacosBtSettings {
    /// The user turned the experimental option on.
    pub enabled: bool,
    /// Which address the pairing PIN uses (PRT-14).
    pub pin_source: PinSource,
    /// Inquiry length in seconds (the Bluetooth inquiry unit is 1.28 s; the OS rounds).
    pub inquiry_seconds: u8,
    /// How long to wait for pairing to finish, in seconds.
    pub pairing_timeout_seconds: u8,
}

impl Default for MacosBtSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            pin_source: PinSource::HostAddressReversed,
            inquiry_seconds: 10,
            pairing_timeout_seconds: 30,
        }
    }
}

impl MacosBtSettings {
    /// Refuses when the experimental option is off.
    ///
    /// # Errors
    ///
    /// [`DirectError::Disabled`] when `enabled` is false.
    pub fn ensure_enabled(&self) -> Result<(), DirectError> {
        if self.enabled {
            Ok(())
        } else {
            Err(DirectError::Disabled)
        }
    }
}

/// Errors of Bluetooth direct. OS codes are kept raw for the diagnostics text.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum DirectError {
    /// The experimental option is off.
    Disabled,
    /// Bluetooth direct is not implemented on this OS yet.
    Unsupported,
    /// The OS denied Bluetooth access (TCC on macOS).
    PermissionDenied,
    /// No Bluetooth controller, or it is powered off.
    BluetoothOff,
    /// An address could not be parsed.
    BadAddress(String),
    /// The inquiry could not start or failed (OS status code).
    Inquiry(i32),
    /// No board with that address is known to the OS.
    NotFound(String),
    /// Pairing failed (OS status code).
    Pairing(i32),
    /// Pairing did not finish in time; on macOS 27 this is the known PIN breakage (ADR-0005).
    PairingTimeout {
        /// The OS asked us for the PIN before giving up. `false` on macOS 27 (ADR-0005, E3).
        pin_requested: bool,
    },
    /// The baseband connection could not be opened (OS status code).
    Connect(i32),
    /// An L2CAP channel could not be opened.
    ChannelOpen {
        /// The PSM that failed.
        psm: u16,
        /// OS status code.
        code: i32,
    },
    /// A write on the interrupt channel failed (OS status code).
    Write(i32),
    /// A channel closed while the session ran.
    ConnectionLost,
    /// A packet did not have the expected framing.
    Framing(String),
}

impl DirectError {
    /// What the UI should offer the user (spec §11).
    #[must_use]
    pub fn remedy(&self) -> Remedy {
        match self {
            Self::Disabled => Remedy::EnableSetting,
            Self::PermissionDenied => Remedy::GrantPermission,
            Self::BluetoothOff => Remedy::TurnBluetoothOn,
            Self::Inquiry(_) | Self::NotFound(_) | Self::Pairing(_) | Self::Connect(_) => {
                Remedy::RetryWithSync
            }
            Self::ConnectionLost | Self::Write(_) => Remedy::Reconnect,
            Self::Unsupported
            | Self::BadAddress(_)
            | Self::PairingTimeout { .. }
            | Self::ChannelOpen { .. }
            | Self::Framing(_) => Remedy::UseLink,
        }
    }
}

impl fmt::Display for DirectError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Disabled => write!(f, "experimental Bluetooth direct is turned off"),
            Self::Unsupported => write!(f, "Bluetooth direct is not available on this OS"),
            Self::PermissionDenied => write!(f, "Bluetooth access was denied"),
            Self::BluetoothOff => write!(f, "Bluetooth is off or missing"),
            Self::BadAddress(text) => write!(f, "invalid Bluetooth address: {text:?}"),
            Self::Inquiry(code) => write!(f, "Bluetooth inquiry failed (status {code:#x})"),
            Self::NotFound(addr) => write!(f, "no board known at {addr}"),
            Self::Pairing(code) => write!(f, "pairing failed (status {code:#x})"),
            Self::PairingTimeout { pin_requested } => {
                let asked = if *pin_requested { "after" } else { "without" };
                write!(f, "pairing timed out {asked} a PIN request")
            }
            Self::Connect(code) => write!(f, "connection failed (status {code:#x})"),
            Self::ChannelOpen { psm, code } => {
                write!(
                    f,
                    "L2CAP channel {psm:#06x} failed to open (status {code:#x})"
                )
            }
            Self::Write(code) => write!(f, "write failed (status {code:#x})"),
            Self::ConnectionLost => write!(f, "connection lost"),
            Self::Framing(why) => write!(f, "framing error: {why}"),
        }
    }
}

impl std::error::Error for DirectError {}

impl From<AddressError> for DirectError {
    fn from(error: AddressError) -> Self {
        Self::BadAddress(error.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::address::BtAddress;

    #[test]
    fn prt21_psms_are_hid_control_and_interrupt() {
        assert_eq!(PSM_CONTROL, 0x11);
        assert_eq!(PSM_INTERRUPT, 0x13);
    }

    #[test]
    fn prt02_board_name_matches_exactly() {
        assert!(is_board_name("Nintendo RVL-WBC-01"));
        assert!(is_board_name("  Nintendo RVL-WBC-01\n"));
        assert!(!is_board_name("Nintendo RVL-CNT-01"));
        assert!(!is_board_name("nintendo rvl-wbc-01"));
        assert!(!is_board_name(""));
    }

    #[test]
    fn prt14_macos_pin_defaults_to_the_sync_variant() {
        assert_eq!(
            MacosBtSettings::default().pin_source,
            PinSource::HostAddressReversed
        );
    }

    #[test]
    fn address_errors_become_bad_address() {
        let error = "nope".parse::<BtAddress>().map_err(DirectError::from);
        assert_eq!(error, Err(DirectError::BadAddress("nope".to_owned())));
    }

    #[test]
    fn prt21_input_header_is_stripped() -> Result<(), DirectError> {
        assert_eq!(
            strip_input_header(&[0xA1, 0x32, 0x00, 0x08])?,
            &[0x32, 0x00, 0x08]
        );
        Ok(())
    }

    #[test]
    fn prt21_bad_input_framing_is_rejected() {
        for packet in [&[][..], &[0xA1], &[0xA2, 0x32], &[0x32, 0x00]] {
            assert!(
                matches!(strip_input_header(packet), Err(DirectError::Framing(_))),
                "{packet:?}"
            );
        }
    }

    #[test]
    fn prt21_output_gets_a2_header() -> Result<(), DirectError> {
        assert_eq!(frame_output(&[0x15, 0x00])?, vec![0xA2, 0x15, 0x00]);
        assert!(matches!(frame_output(&[]), Err(DirectError::Framing(_))));
        Ok(())
    }

    #[test]
    fn output_then_input_framing_round_trips() -> Result<(), DirectError> {
        for len in 1..=22u8 {
            let report: Vec<u8> = (0..len).collect();
            let mut packet = frame_output(&report)?;
            packet[0] = HEADER_INPUT;
            assert_eq!(strip_input_header(&packet)?, &report[..]);
        }
        Ok(())
    }

    #[test]
    fn session_clock_builds_native_reports_in_order() -> Result<(), DirectError> {
        let clock = SessionClock::start();
        let first = clock.report(&[0xA1, 0x20, 0x00])?;
        let second = clock.report(&[0xA1, 0x32, 0x00])?;
        assert_eq!(first.bytes, vec![0x20, 0x00]);
        assert_eq!(first.clock, ReportClock::Native);
        assert!(second.t_us >= first.t_us);
        assert!(clock.report(&[0x32]).is_err());
        let origin = Instant::now();
        let shared = SessionClock::with_origin(origin);
        assert!(shared.now_us() <= SessionClock::with_origin(origin).now_us());
        Ok(())
    }

    #[test]
    fn macos_setting_is_off_by_default() {
        let settings = MacosBtSettings::default();
        assert!(!settings.enabled);
        assert_eq!(settings.ensure_enabled(), Err(DirectError::Disabled));
        let on = MacosBtSettings {
            enabled: true,
            ..settings
        };
        assert_eq!(on.ensure_enabled(), Ok(()));
    }

    #[test]
    fn errors_map_to_spec_section_11_remedies() {
        assert_eq!(DirectError::Disabled.remedy(), Remedy::EnableSetting);
        assert_eq!(
            DirectError::PermissionDenied.remedy(),
            Remedy::GrantPermission
        );
        assert_eq!(DirectError::BluetoothOff.remedy(), Remedy::TurnBluetoothOn);
        assert_eq!(DirectError::Pairing(-1).remedy(), Remedy::RetryWithSync);
        assert_eq!(DirectError::ConnectionLost.remedy(), Remedy::Reconnect);
        assert_eq!(
            DirectError::PairingTimeout {
                pin_requested: false
            }
            .remedy(),
            Remedy::UseLink
        );
        assert_eq!(
            DirectError::ChannelOpen {
                psm: PSM_INTERRUPT,
                code: 1
            }
            .remedy(),
            Remedy::UseLink
        );
    }

    #[test]
    fn errors_have_readable_messages() {
        let text = DirectError::ChannelOpen {
            psm: PSM_INTERRUPT,
            code: 0x2bc,
        }
        .to_string();
        assert_eq!(text, "L2CAP channel 0x0013 failed to open (status 0x2bc)");
        assert_eq!(
            DirectError::Disabled.to_string(),
            "experimental Bluetooth direct is turned off"
        );
        assert_eq!(
            DirectError::PairingTimeout {
                pin_requested: false
            }
            .to_string(),
            "pairing timed out without a PIN request"
        );
    }
}
