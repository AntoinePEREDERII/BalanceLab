//! Errors of the HID layer.

use std::fmt;

use crate::device::OutputMethod;

/// An error from the HID layer. The TypeScript side maps it to spec §11.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HidError {
    /// hidapi could not start (missing OS support or permissions).
    Init(String),
    /// No device at the given path, or it could not be opened.
    Open(String),
    /// A read failed: on Bluetooth this usually means the board disconnected.
    Read(String),
    /// An output report could not be written with any allowed method.
    Write {
        /// Each method tried, in order, with the OS message it returned.
        attempts: Vec<(OutputMethod, String)>,
    },
    /// An output report was empty: it needs at least its report ID.
    EmptyReport,
}

impl fmt::Display for HidError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Init(msg) => write!(f, "HID layer unavailable: {msg}"),
            Self::Open(msg) => write!(f, "cannot open the HID device: {msg}"),
            Self::Read(msg) => write!(f, "HID read failed: {msg}"),
            Self::Write { attempts } => {
                write!(f, "HID output report failed")?;
                for (method, msg) in attempts {
                    write!(f, "; {}: {msg}", method.as_str())?;
                }
                Ok(())
            }
            Self::EmptyReport => write!(f, "an output report needs at least its report ID"),
        }
    }
}

impl std::error::Error for HidError {}

#[cfg(test)]
mod tests {
    use super::HidError;
    use crate::device::OutputMethod;

    #[test]
    fn write_error_lists_every_attempt() {
        let err = HidError::Write {
            attempts: vec![
                (OutputMethod::WriteFile, "a".to_owned()),
                (OutputMethod::SetOutputReport, "b".to_owned()),
            ],
        };
        assert_eq!(
            err.to_string(),
            "HID output report failed; WriteFile: a; HidD_SetOutputReport: b"
        );
    }

    #[test]
    fn other_errors_have_messages() {
        assert!(
            HidError::Init("x".into())
                .to_string()
                .contains("unavailable")
        );
        assert!(HidError::Open("x".into()).to_string().contains("open"));
        assert!(HidError::Read("x".into()).to_string().contains("read"));
        assert!(HidError::EmptyReport.to_string().contains("report ID"));
    }
}
