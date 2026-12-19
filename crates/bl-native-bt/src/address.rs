//! Bluetooth device addresses.

use std::fmt;
use std::str::FromStr;

/// A Bluetooth device address, stored in display order: `11:22:33:44:55:66`
/// is `[0x11, 0x22, 0x33, 0x44, 0x55, 0x66]`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct BtAddress(pub [u8; 6]);

/// The text is not an address of the form `11:22:33:44:55:66`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AddressError(pub String);

impl fmt::Display for AddressError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "not a Bluetooth address: {:?}", self.0)
    }
}

impl std::error::Error for AddressError {}

impl BtAddress {
    /// The address bytes in over-the-air order, least significant byte first.
    /// Win32 `BLUETOOTH_ADDRESS.rgBytes` uses this order.
    #[must_use]
    pub fn to_le_bytes(self) -> [u8; 6] {
        let mut bytes = self.0;
        bytes.reverse();
        bytes
    }

    /// Builds an address from bytes in over-the-air order.
    #[must_use]
    pub fn from_le_bytes(mut bytes: [u8; 6]) -> Self {
        bytes.reverse();
        Self(bytes)
    }

    /// The address with its first four bytes hidden, for diagnostics:
    /// `XX:XX:XX:XX:55:66`. The full address of the host is never logged.
    #[must_use]
    pub fn redacted(self) -> String {
        format!("XX:XX:XX:XX:{:02X}:{:02X}", self.0[4], self.0[5])
    }
}

impl fmt::Display for BtAddress {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let bytes = self.0;
        write!(
            f,
            "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
            bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5]
        )
    }
}

impl FromStr for BtAddress {
    type Err = AddressError;

    fn from_str(s: &str) -> Result<Self, Self::Err> {
        let err = || AddressError(s.to_owned());
        let parts: Vec<&str> = s.trim().split([':', '-']).collect();
        if parts.len() != 6 {
            return Err(err());
        }
        let mut bytes = [0_u8; 6];
        for (byte, part) in bytes.iter_mut().zip(parts) {
            if part.len() != 2 {
                return Err(err());
            }
            *byte = u8::from_str_radix(part, 16).map_err(|_| err())?;
        }
        Ok(Self(bytes))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_and_displays_an_address() {
        let addr: Result<BtAddress, _> = "11:22:33:44:55:66".parse();
        assert_eq!(addr, Ok(BtAddress([0x11, 0x22, 0x33, 0x44, 0x55, 0x66])));
        let lower: Result<BtAddress, _> = "aa-bb-cc-dd-ee-0f".parse();
        assert_eq!(
            lower.map(|a| a.to_string()),
            Ok("AA:BB:CC:DD:EE:0F".to_owned())
        );
    }

    #[test]
    fn rejects_malformed_addresses() {
        for bad in [
            "",
            "11:22:33:44:55",
            "11:22:33:44:55:66:77",
            "1:22:33:44:55:66",
            "GG:22:33:44:55:66",
        ] {
            assert!(bad.parse::<BtAddress>().is_err(), "{bad}");
        }
        let err = "x".parse::<BtAddress>().err().map(|e| e.to_string());
        assert_eq!(err, Some("not a Bluetooth address: \"x\"".to_owned()));
    }

    #[test]
    fn little_endian_round_trip() {
        let addr = BtAddress([0x11, 0x22, 0x33, 0x44, 0x55, 0x66]);
        assert_eq!(addr.to_le_bytes(), [0x66, 0x55, 0x44, 0x33, 0x22, 0x11]);
        assert_eq!(BtAddress::from_le_bytes(addr.to_le_bytes()), addr);
    }

    #[test]
    fn redaction_hides_the_first_four_bytes() {
        let addr = BtAddress([0x11, 0x22, 0x33, 0x44, 0x55, 0x66]);
        assert_eq!(addr.redacted(), "XX:XX:XX:XX:55:66");
    }
}
