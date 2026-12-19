//! The legacy pairing PIN (PRT-14).
//!
//! PRT-14 is rated `verify` and single-source: which address gives the PIN is
//! settled on the hardware day (J+21 step WBT-2). Both variants stay
//! selectable through [`PinSource`].

use crate::address::BtAddress;

/// Which address the 6-byte binary PIN comes from (PRT-14).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum PinSource {
    /// The host adapter address, reversed: SYNC-button pairing, after which
    /// the board remembers the host.
    HostAddressReversed,
    /// The board's own address, reversed: temporary pairing.
    BoardAddressReversed,
}

impl PinSource {
    /// Name used in diagnostics and in the J+21 results.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::HostAddressReversed => "host-address-reversed",
            Self::BoardAddressReversed => "board-address-reversed",
        }
    }
}

/// The 6 binary PIN bytes: the chosen address in reverse byte order (PRT-14).
/// `11:22:33:44:55:66` gives `66 55 44 33 22 11`.
#[must_use]
pub fn pairing_pin(source: PinSource, host: BtAddress, board: BtAddress) -> [u8; 6] {
    match source {
        PinSource::HostAddressReversed => host.to_le_bytes(),
        PinSource::BoardAddressReversed => board.to_le_bytes(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOST: BtAddress = BtAddress([0x11, 0x22, 0x33, 0x44, 0x55, 0x66]);
    const BOARD: BtAddress = BtAddress([0x00, 0x1F, 0x32, 0xAA, 0xBB, 0xCC]);

    #[test]
    fn prt14_host_pin_is_the_host_address_reversed() {
        assert_eq!(
            pairing_pin(PinSource::HostAddressReversed, HOST, BOARD),
            [0x66, 0x55, 0x44, 0x33, 0x22, 0x11]
        );
    }

    #[test]
    fn prt14_board_pin_is_the_board_address_reversed() {
        assert_eq!(
            pairing_pin(PinSource::BoardAddressReversed, HOST, BOARD),
            [0xCC, 0xBB, 0xAA, 0x32, 0x1F, 0x00]
        );
    }

    #[test]
    fn pin_source_names() {
        assert_eq!(
            PinSource::HostAddressReversed.as_str(),
            "host-address-reversed"
        );
        assert_eq!(
            PinSource::BoardAddressReversed.as_str(),
            "board-address-reversed"
        );
    }
}
