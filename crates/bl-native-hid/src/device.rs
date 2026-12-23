//! An open board device: timestamped reads and output reports with fallback.

use crate::clock::MonotonicClock;
use crate::error::HidError;
use crate::report::{RawReport, ReportClock};

/// Size of the read buffer. Larger than any report the board sends, so a
/// report is never truncated; only the bytes read are kept.
pub const READ_BUFFER_LEN: usize = 64;

/// How an output report reaches the device (spec §7.3).
///
/// Windows Bluetooth stacks differ: some accept output reports only through
/// `WriteFile` on the interrupt channel, others only through
/// `HidD_SetOutputReport`. On other systems the same two hidapi calls map to
/// their own OS primitives.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OutputMethod {
    /// hidapi `hid_write` (`WriteFile` on Windows).
    WriteFile,
    /// hidapi `hid_send_output_report` (`HidD_SetOutputReport` on Windows).
    SetOutputReport,
}

impl OutputMethod {
    /// The name shown in diagnostics and in the J+21 results (WBT-4).
    #[must_use]
    pub fn as_str(self) -> &'static str {
        match self {
            Self::WriteFile => "WriteFile",
            Self::SetOutputReport => "HidD_SetOutputReport",
        }
    }

    /// The other method.
    #[must_use]
    pub fn other(self) -> Self {
        match self {
            Self::WriteFile => Self::SetOutputReport,
            Self::SetOutputReport => Self::WriteFile,
        }
    }
}

/// Which output methods [`BoardDevice::send`] may use.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OutputPolicy {
    /// Try `first`, then the other method. The method that worked is
    /// remembered and tried first next time.
    Auto {
        /// Method tried first until one has worked.
        first: OutputMethod,
    },
    /// Use one method only (set from the diagnostics or after J+21).
    Only(OutputMethod),
}

impl Default for OutputPolicy {
    fn default() -> Self {
        Self::Auto {
            first: OutputMethod::WriteFile,
        }
    }
}

/// The raw calls on an open HID device. hidapi implements it; tests mock it.
pub trait HidHandle {
    /// Reads one input report into `buf`, waiting at most `timeout_ms`
    /// (`-1` blocks). Returns the number of bytes read, `0` on timeout.
    ///
    /// # Errors
    /// The OS error message when the read fails.
    fn read_timeout(&mut self, buf: &mut [u8], timeout_ms: i32) -> Result<usize, String>;

    /// Writes an output report with `hid_write` (`WriteFile`).
    ///
    /// # Errors
    /// The OS error message when the write fails.
    fn write(&mut self, data: &[u8]) -> Result<(), String>;

    /// Writes an output report with `hid_send_output_report`
    /// (`HidD_SetOutputReport`).
    ///
    /// # Errors
    /// The OS error message when the write fails.
    fn send_output_report(&mut self, data: &[u8]) -> Result<(), String>;
}

/// An open board: reports in with native timestamps, reports out with the
/// output-method fallback.
#[derive(Debug)]
pub struct BoardDevice<H, C> {
    handle: H,
    clock: C,
    policy: OutputPolicy,
    working: Option<OutputMethod>,
}

impl<H: HidHandle, C: MonotonicClock> BoardDevice<H, C> {
    /// Wraps an open handle.
    pub fn new(handle: H, clock: C, policy: OutputPolicy) -> Self {
        Self {
            handle,
            clock,
            policy,
            working: None,
        }
    }

    /// The output method that last worked, if any. Shown in the diagnostics
    /// (J+21 step WBT-4).
    #[must_use]
    pub fn working_output_method(&self) -> Option<OutputMethod> {
        self.working
    }

    /// Reads one report, timestamped as soon as the read returns.
    /// Returns `None` on timeout.
    ///
    /// # Errors
    /// [`HidError::Read`] when the OS read fails, usually a disconnection.
    pub fn read(&mut self, timeout_ms: i32) -> Result<Option<RawReport>, HidError> {
        let mut buf = [0_u8; READ_BUFFER_LEN];
        let n = self
            .handle
            .read_timeout(&mut buf, timeout_ms)
            .map_err(HidError::Read)?;
        let t_us = self.clock.now_us();
        if n == 0 {
            return Ok(None);
        }
        Ok(Some(RawReport {
            bytes: buf[..n.min(READ_BUFFER_LEN)].to_vec(),
            t_us,
            clock: ReportClock::Native,
        }))
    }

    /// Sends one output report: `[reportId, ...payload]`, without the `0xA2`
    /// header (PRT-21). Returns the method that worked.
    ///
    /// # Errors
    /// [`HidError::EmptyReport`] for an empty buffer; [`HidError::Write`] when
    /// every allowed method failed.
    pub fn send(&mut self, bytes: &[u8]) -> Result<OutputMethod, HidError> {
        if bytes.is_empty() {
            return Err(HidError::EmptyReport);
        }
        let order: Vec<OutputMethod> = match self.policy {
            OutputPolicy::Only(method) => vec![method],
            OutputPolicy::Auto { first } => {
                let preferred = self.working.unwrap_or(first);
                vec![preferred, preferred.other()]
            }
        };
        let mut attempts = Vec::new();
        for method in order {
            let result = match method {
                OutputMethod::WriteFile => self.handle.write(bytes),
                OutputMethod::SetOutputReport => self.handle.send_output_report(bytes),
            };
            match result {
                Ok(()) => {
                    self.working = Some(method);
                    return Ok(method);
                }
                Err(msg) => attempts.push((method, msg)),
            }
        }
        Err(HidError::Write { attempts })
    }

    /// Gives the handle back, closing nothing.
    pub fn into_inner(self) -> H {
        self.handle
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;
    use std::collections::VecDeque;

    /// Clock that advances 250 µs each time it is read.
    struct StepClock(Cell<u64>);

    impl MonotonicClock for StepClock {
        fn now_us(&self) -> u64 {
            let t = self.0.get() + 250;
            self.0.set(t);
            t
        }
    }

    #[derive(Default)]
    struct MockHandle {
        reads: VecDeque<Result<Vec<u8>, String>>,
        write_ok: bool,
        set_output_ok: bool,
        log: Vec<(OutputMethod, Vec<u8>)>,
    }

    impl HidHandle for MockHandle {
        fn read_timeout(&mut self, buf: &mut [u8], _timeout_ms: i32) -> Result<usize, String> {
            match self.reads.pop_front() {
                None => Ok(0),
                Some(Err(e)) => Err(e),
                Some(Ok(bytes)) => {
                    buf[..bytes.len()].copy_from_slice(&bytes);
                    Ok(bytes.len())
                }
            }
        }

        fn write(&mut self, data: &[u8]) -> Result<(), String> {
            self.log.push((OutputMethod::WriteFile, data.to_vec()));
            if self.write_ok {
                Ok(())
            } else {
                Err("write refused".into())
            }
        }

        fn send_output_report(&mut self, data: &[u8]) -> Result<(), String> {
            self.log
                .push((OutputMethod::SetOutputReport, data.to_vec()));
            if self.set_output_ok {
                Ok(())
            } else {
                Err("set refused".into())
            }
        }
    }

    fn device(handle: MockHandle, policy: OutputPolicy) -> BoardDevice<MockHandle, StepClock> {
        BoardDevice::new(handle, StepClock(Cell::new(0)), policy)
    }

    #[test]
    fn read_returns_the_bytes_with_a_native_timestamp() {
        let mut handle = MockHandle::default();
        handle.reads.push_back(Ok(vec![0x20, 0x00, 0x00]));
        handle.reads.push_back(Ok(vec![0x32, 0x00, 0x00, 0x01]));
        let mut dev = device(handle, OutputPolicy::default());

        let first = dev.read(10).ok().flatten();
        let second = dev.read(10).ok().flatten();
        assert_eq!(
            first,
            Some(RawReport {
                bytes: vec![0x20, 0x00, 0x00],
                t_us: 250,
                clock: ReportClock::Native,
            })
        );
        assert_eq!(
            second.map(|r| (r.bytes, r.t_us)),
            Some((vec![0x32, 0, 0, 1], 500))
        );
    }

    #[test]
    fn read_timeout_gives_none_and_errors_are_typed() {
        let mut handle = MockHandle::default();
        handle.reads.push_back(Err("device disconnected".into()));
        let mut dev = device(handle, OutputPolicy::default());
        assert_eq!(
            dev.read(10),
            Err(HidError::Read("device disconnected".into()))
        );
        assert_eq!(dev.read(10), Ok(None));
    }

    #[test]
    fn send_rejects_an_empty_report() {
        let mut dev = device(MockHandle::default(), OutputPolicy::default());
        assert_eq!(dev.send(&[]), Err(HidError::EmptyReport));
    }

    #[test]
    fn send_uses_write_file_first_by_default() {
        let handle = MockHandle {
            write_ok: true,
            set_output_ok: true,
            ..MockHandle::default()
        };
        let mut dev = device(handle, OutputPolicy::default());
        assert_eq!(dev.send(&[0x11, 0x10]), Ok(OutputMethod::WriteFile));
        assert_eq!(dev.working_output_method(), Some(OutputMethod::WriteFile));
        assert_eq!(
            dev.into_inner().log,
            vec![(OutputMethod::WriteFile, vec![0x11, 0x10])]
        );
    }

    #[test]
    fn send_falls_back_to_set_output_report_and_remembers_it() {
        let handle = MockHandle {
            write_ok: false,
            set_output_ok: true,
            ..MockHandle::default()
        };
        let mut dev = device(handle, OutputPolicy::default());
        assert_eq!(dev.send(&[0x11, 0x10]), Ok(OutputMethod::SetOutputReport));
        assert_eq!(dev.send(&[0x15, 0x00]), Ok(OutputMethod::SetOutputReport));
        let methods: Vec<OutputMethod> = dev.into_inner().log.into_iter().map(|(m, _)| m).collect();
        assert_eq!(
            methods,
            vec![
                OutputMethod::WriteFile,
                OutputMethod::SetOutputReport,
                OutputMethod::SetOutputReport,
            ]
        );
    }

    #[test]
    fn send_falls_back_again_when_the_remembered_method_stops_working() {
        let handle = MockHandle {
            write_ok: true,
            set_output_ok: true,
            ..MockHandle::default()
        };
        let mut dev = device(handle, OutputPolicy::default());
        assert_eq!(dev.send(&[0x11, 0x10]), Ok(OutputMethod::WriteFile));
        dev.handle.write_ok = false;
        assert_eq!(dev.send(&[0x11, 0x00]), Ok(OutputMethod::SetOutputReport));
        assert_eq!(
            dev.working_output_method(),
            Some(OutputMethod::SetOutputReport)
        );
    }

    #[test]
    fn send_reports_every_failed_method() {
        let mut dev = device(
            MockHandle::default(),
            OutputPolicy::Auto {
                first: OutputMethod::SetOutputReport,
            },
        );
        assert_eq!(
            dev.send(&[0x11, 0x10]),
            Err(HidError::Write {
                attempts: vec![
                    (OutputMethod::SetOutputReport, "set refused".into()),
                    (OutputMethod::WriteFile, "write refused".into()),
                ],
            })
        );
        assert_eq!(dev.working_output_method(), None);
    }

    #[test]
    fn only_policy_never_falls_back() {
        let handle = MockHandle {
            write_ok: false,
            set_output_ok: true,
            ..MockHandle::default()
        };
        let mut dev = device(handle, OutputPolicy::Only(OutputMethod::WriteFile));
        assert_eq!(
            dev.send(&[0x11, 0x10]),
            Err(HidError::Write {
                attempts: vec![(OutputMethod::WriteFile, "write refused".into())],
            })
        );
    }

    #[test]
    fn method_names_and_other() {
        assert_eq!(OutputMethod::WriteFile.as_str(), "WriteFile");
        assert_eq!(
            OutputMethod::SetOutputReport.as_str(),
            "HidD_SetOutputReport"
        );
        assert_eq!(
            OutputMethod::WriteFile.other(),
            OutputMethod::SetOutputReport
        );
        assert_eq!(
            OutputMethod::SetOutputReport.other(),
            OutputMethod::WriteFile
        );
    }
}
