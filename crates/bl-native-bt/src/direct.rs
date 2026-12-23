//! Platform-neutral pieces of Bluetooth direct: constants, framing, pairing PIN,
//! settings and errors.
//!
//! The OS modules (`macos`, later `windows` and `linux`) only move bytes. Everything
//! here is pure and tested on every OS.

use std::fmt;
use std::time::Instant;

/// L2CAP PSM of the HID control channel (PRT-21).
pub const PSM_CONTROL: u16 = 0x11;
/// L2CAP PSM of the HID interrupt channel, which carries input and output reports (PRT-21).
pub const PSM_INTERRUPT: u16 = 0x13;

/// Bluetooth name of the board (PRT-02).
pub const BOARD_NAME: &str = "Nintendo RVL-WBC-01";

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

/// A Bluetooth device address, most significant byte first, as people write it.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub struct BdAddr(pub [u8; 6]);

impl BdAddr {
    /// Parses `11:22:33:44:55:66` or `11-22-33-44-55-66`, in either case.
    ///
    /// # Errors
    ///
    /// [`BtError::BadAddress`] when the text is not six two-digit hex bytes.
    pub fn parse(text: &str) -> Result<Self, BtError> {
        let bad = || BtError::BadAddress(text.to_owned());
        let parts: Vec<&str> = text.trim().split([':', '-']).collect();
        if parts.len() != 6 {
            return Err(bad());
        }
        let mut bytes = [0u8; 6];
        for (byte, part) in bytes.iter_mut().zip(parts) {
            if part.len() != 2 {
                return Err(bad());
            }
            *byte = u8::from_str_radix(part, 16).map_err(|_| bad())?;
        }
        Ok(Self(bytes))
    }

    /// The bytes in reverse order, least significant first.
    #[must_use]
    pub fn reversed(self) -> [u8; 6] {
        let mut bytes = self.0;
        bytes.reverse();
        bytes
    }
}

impl fmt::Display for BdAddr {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for (index, byte) in self.0.iter().enumerate() {
            if index > 0 {
                f.write_str(":")?;
            }
            write!(f, "{byte:02X}")?;
        }
        Ok(())
    }
}

/// Which address the pairing PIN is made of (PRT-14, `verify`: both stay selectable).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub enum PinMode {
    /// The host adapter's address, reversed. Used with the board's SYNC button; the
    /// board then remembers the host (bonding).
    #[default]
    HostAddress,
    /// The board's own address, reversed (temporary pairing on the Wii Remote; unknown
    /// whether the board supports it).
    BoardAddress,
}

/// The 6-byte binary pairing PIN (PRT-14).
#[must_use]
pub fn pairing_pin(mode: PinMode, host: BdAddr, board: BdAddr) -> [u8; 6] {
    match mode {
        PinMode::HostAddress => host.reversed(),
        PinMode::BoardAddress => board.reversed(),
    }
}

/// Removes the `0xA1` header from a packet read on the interrupt channel, giving the
/// `RawReport` bytes: report ID, then payload (PRT-21, spec §6.3).
///
/// # Errors
///
/// [`BtError::Framing`] when the packet is empty, has no report ID, or does not start
/// with `0xA1`.
pub fn strip_input_header(packet: &[u8]) -> Result<&[u8], BtError> {
    match packet {
        [HEADER_INPUT, report @ ..] if !report.is_empty() => Ok(report),
        [HEADER_INPUT] => Err(BtError::Framing("input packet has no report ID".into())),
        [] => Err(BtError::Framing("empty input packet".into())),
        [other, ..] => Err(BtError::Framing(format!(
            "input packet starts with {other:#04x}, expected {HEADER_INPUT:#04x}"
        ))),
    }
}

/// Prefixes an output report (report ID, then payload) with `0xA2` for the interrupt
/// channel (PRT-21).
///
/// # Errors
///
/// [`BtError::Framing`] when the report is empty.
pub fn frame_output(report: &[u8]) -> Result<Vec<u8>, BtError> {
    if report.is_empty() {
        return Err(BtError::Framing("empty output report".into()));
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
    pub fn report(&self, packet: &[u8]) -> Result<RawReport, BtError> {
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
    pub pin_mode: PinMode,
    /// Inquiry length in seconds (the Bluetooth inquiry unit is 1.28 s; the OS rounds).
    pub inquiry_seconds: u8,
    /// How long to wait for pairing to finish, in seconds.
    pub pairing_timeout_seconds: u8,
}

impl Default for MacosBtSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            pin_mode: PinMode::HostAddress,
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
    /// [`BtError::Disabled`] when `enabled` is false.
    pub fn ensure_enabled(&self) -> Result<(), BtError> {
        if self.enabled {
            Ok(())
        } else {
            Err(BtError::Disabled)
        }
    }
}

/// What the UI should do about an error (spec §11).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Remedy {
    /// Turn the experimental option on first.
    EnableSetting,
    /// Grant Bluetooth access in System Settings → Privacy & Security → Bluetooth.
    GrantPermission,
    /// Turn Bluetooth on.
    TurnBluetoothOn,
    /// Retry, with the SYNC-button instructions (spec §11, "board not answering pairing").
    RetryWithSync,
    /// Reconnect with backoff (spec §11, "connection lost").
    Reconnect,
    /// Use the BalanceLab Link instead (spec §7.3: the Link is the macOS fallback).
    UseLink,
}

/// Errors of Bluetooth direct. OS codes are kept raw for the diagnostics text.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum BtError {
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

impl BtError {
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

impl fmt::Display for BtError {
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

impl std::error::Error for BtError {}

#[cfg(test)]
mod tests {
    use super::*;

    fn addr(text: &str) -> Result<BdAddr, BtError> {
        BdAddr::parse(text)
    }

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
    fn address_parses_colons_and_dashes() -> Result<(), BtError> {
        let expected = BdAddr([0x11, 0x22, 0x33, 0x44, 0x55, 0x66]);
        assert_eq!(addr("11:22:33:44:55:66")?, expected);
        assert_eq!(addr("11-22-33-44-55-66")?, expected);
        assert_eq!(
            addr("aa-bb-cc-dd-ee-ff")?,
            BdAddr([0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0xFF])
        );
        assert_eq!(expected.to_string(), "11:22:33:44:55:66");
        Ok(())
    }

    #[test]
    fn address_rejects_malformed_text() {
        for text in [
            "",
            "11:22:33:44:55",
            "11:22:33:44:55:66:77",
            "1:22:33:44:55:66",
            "zz:22:33:44:55:66",
        ] {
            assert_eq!(
                addr(text),
                Err(BtError::BadAddress(text.to_owned())),
                "{text:?}"
            );
        }
    }

    #[test]
    fn prt14_pin_is_the_chosen_address_reversed() -> Result<(), BtError> {
        let host = addr("11:22:33:44:55:66")?;
        let board = addr("00:1E:35:AA:BB:CC")?;
        assert_eq!(
            pairing_pin(PinMode::HostAddress, host, board),
            [0x66, 0x55, 0x44, 0x33, 0x22, 0x11]
        );
        assert_eq!(
            pairing_pin(PinMode::BoardAddress, host, board),
            [0xCC, 0xBB, 0xAA, 0x35, 0x1E, 0x00]
        );
        assert_eq!(PinMode::default(), PinMode::HostAddress);
        Ok(())
    }

    #[test]
    fn prt21_input_header_is_stripped() -> Result<(), BtError> {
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
                matches!(strip_input_header(packet), Err(BtError::Framing(_))),
                "{packet:?}"
            );
        }
    }

    #[test]
    fn prt21_output_gets_a2_header() -> Result<(), BtError> {
        assert_eq!(frame_output(&[0x15, 0x00])?, vec![0xA2, 0x15, 0x00]);
        assert!(matches!(frame_output(&[]), Err(BtError::Framing(_))));
        Ok(())
    }

    #[test]
    fn output_then_input_framing_round_trips() -> Result<(), BtError> {
        for len in 1..=22u8 {
            let report: Vec<u8> = (0..len).collect();
            let mut packet = frame_output(&report)?;
            packet[0] = HEADER_INPUT;
            assert_eq!(strip_input_header(&packet)?, &report[..]);
        }
        Ok(())
    }

    #[test]
    fn session_clock_builds_native_reports_in_order() -> Result<(), BtError> {
        let clock = SessionClock::start();
        let first = clock.report(&[0xA1, 0x20, 0x00])?;
        let second = clock.report(&[0xA1, 0x32, 0x00])?;
        assert_eq!(first.bytes, vec![0x20, 0x00]);
        assert_eq!(first.clock, ReportClock::Native);
        assert!(second.t_us >= first.t_us);
        assert!(clock.report(&[0x32]).is_err());
        Ok(())
    }

    #[test]
    fn macos_setting_is_off_by_default() {
        let settings = MacosBtSettings::default();
        assert!(!settings.enabled);
        assert_eq!(settings.ensure_enabled(), Err(BtError::Disabled));
        let on = MacosBtSettings {
            enabled: true,
            ..settings
        };
        assert_eq!(on.ensure_enabled(), Ok(()));
    }

    #[test]
    fn errors_map_to_spec_section_11_remedies() {
        assert_eq!(BtError::Disabled.remedy(), Remedy::EnableSetting);
        assert_eq!(BtError::PermissionDenied.remedy(), Remedy::GrantPermission);
        assert_eq!(BtError::BluetoothOff.remedy(), Remedy::TurnBluetoothOn);
        assert_eq!(BtError::Pairing(-1).remedy(), Remedy::RetryWithSync);
        assert_eq!(BtError::ConnectionLost.remedy(), Remedy::Reconnect);
        assert_eq!(
            BtError::PairingTimeout {
                pin_requested: false
            }
            .remedy(),
            Remedy::UseLink
        );
        assert_eq!(
            BtError::ChannelOpen {
                psm: PSM_INTERRUPT,
                code: 1
            }
            .remedy(),
            Remedy::UseLink
        );
    }

    #[test]
    fn errors_have_readable_messages() {
        let text = BtError::ChannelOpen {
            psm: PSM_INTERRUPT,
            code: 0x2bc,
        }
        .to_string();
        assert_eq!(text, "L2CAP channel 0x0013 failed to open (status 0x2bc)");
        assert_eq!(
            BtError::Disabled.to_string(),
            "experimental Bluetooth direct is turned off"
        );
        assert_eq!(
            BtError::PairingTimeout {
                pin_requested: false
            }
            .to_string(),
            "pairing timed out without a PIN request"
        );
    }
}
