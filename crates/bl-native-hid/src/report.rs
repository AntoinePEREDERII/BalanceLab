//! The raw report as it crosses into TypeScript (spec §6.3, `RawReport`).

/// Where a timestamp was taken (spec §6.3): Link clock > native layer > JS.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReportClock {
    /// Timestamp taken by the Link firmware.
    Link,
    /// Timestamp taken by the native layer at read time.
    Native,
    /// Timestamp taken in JavaScript.
    Js,
}

impl ReportClock {
    /// The value used by the TypeScript contract.
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Link => "link",
            Self::Native => "native",
            Self::Js => "js",
        }
    }
}

/// One HID report with its timestamp.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RawReport {
    /// Report ID followed by its payload, without the `0xA1`/`0xA2` transaction
    /// header (PRT-21): an OS HID API never shows that header.
    pub bytes: Vec<u8>,
    /// Monotonic timestamp in microseconds.
    pub t_us: u64,
    /// Where `t_us` was taken.
    pub clock: ReportClock,
}

#[cfg(test)]
mod tests {
    use super::ReportClock;

    #[test]
    fn clock_names_match_the_typescript_contract() {
        assert_eq!(ReportClock::Link.as_str(), "link");
        assert_eq!(ReportClock::Native.as_str(), "native");
        assert_eq!(ReportClock::Js.as_str(), "js");
    }
}
