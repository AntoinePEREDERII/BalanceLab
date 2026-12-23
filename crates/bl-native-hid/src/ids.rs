//! How the board's HID device is recognised.

/// HID vendor ID of the board (PRT-03, confidence `probable`).
pub const VENDOR_ID: u16 = 0x057E;

/// HID product ID of the board (PRT-03, confidence `probable`).
///
/// The Wii Remote has the same PID, so the PID alone never identifies the
/// board (PRT-03 notes): see [`classify`].
pub const PRODUCT_ID: u16 = 0x0306;

/// Bluetooth and HID name of the board (PRT-02).
pub const BOARD_NAME: &str = "Nintendo RVL-WBC-01";

/// Name prefix of the Wii Remote variants (PRT-02 notes).
pub const WII_REMOTE_NAME_PREFIX: &str = "Nintendo RVL-CNT-01";

/// What a HID device is, as far as the native layer can tell.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DeviceMatch {
    /// VID/PID match and the product string is the board name (PRT-02).
    Board,
    /// VID/PID match and the product string is missing or unknown. Some OS
    /// stacks do not expose the name; the TypeScript driver then confirms the
    /// board through its extension ID (PRT-04) after opening it.
    Unconfirmed,
    /// VID/PID match but the name is a Wii Remote's: not a balance board.
    WiiRemote,
    /// Another device.
    Other,
}

impl DeviceMatch {
    /// Whether the device may be offered as a board candidate.
    #[must_use]
    pub fn is_candidate(self) -> bool {
        matches!(self, Self::Board | Self::Unconfirmed)
    }
}

/// Classifies a HID device from its IDs and product string.
#[must_use]
pub fn classify(vendor_id: u16, product_id: u16, product: Option<&str>) -> DeviceMatch {
    if vendor_id != VENDOR_ID || product_id != PRODUCT_ID {
        return DeviceMatch::Other;
    }
    match product.map(str::trim) {
        Some(BOARD_NAME) => DeviceMatch::Board,
        Some(name) if name.starts_with(WII_REMOTE_NAME_PREFIX) => DeviceMatch::WiiRemote,
        _ => DeviceMatch::Unconfirmed,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prt03_ids_match_the_dossier() {
        assert_eq!(VENDOR_ID, 0x057E);
        assert_eq!(PRODUCT_ID, 0x0306);
    }

    #[test]
    fn prt02_board_name_identifies_the_board() {
        assert_eq!(
            classify(0x057E, 0x0306, Some("Nintendo RVL-WBC-01")),
            DeviceMatch::Board
        );
        assert_eq!(
            classify(0x057E, 0x0306, Some(" Nintendo RVL-WBC-01 ")),
            DeviceMatch::Board
        );
    }

    #[test]
    fn prt03_pid_alone_is_not_enough() {
        assert_eq!(classify(0x057E, 0x0306, None), DeviceMatch::Unconfirmed);
        assert_eq!(classify(0x057E, 0x0306, Some("")), DeviceMatch::Unconfirmed);
        assert!(DeviceMatch::Unconfirmed.is_candidate());
    }

    #[test]
    fn prt02_wii_remotes_are_not_boards() {
        assert_eq!(
            classify(0x057E, 0x0306, Some("Nintendo RVL-CNT-01")),
            DeviceMatch::WiiRemote
        );
        assert_eq!(
            classify(0x057E, 0x0306, Some("Nintendo RVL-CNT-01-TR")),
            DeviceMatch::WiiRemote
        );
        assert!(!DeviceMatch::WiiRemote.is_candidate());
    }

    #[test]
    fn other_ids_are_other_devices() {
        assert_eq!(
            classify(0x057E, 0x0330, Some(BOARD_NAME)),
            DeviceMatch::Other
        );
        assert_eq!(
            classify(0x1234, 0x0306, Some(BOARD_NAME)),
            DeviceMatch::Other
        );
        assert!(!DeviceMatch::Other.is_candidate());
    }
}
