//! An open board over `bl-native-hid`, used by the Windows backend (#18, #82).
//!
//! The device is opened twice: one handle for the reader thread, one for
//! `send`. A send then never waits for a read in progress, so the driver's
//! init requests (PRT-36: 1 s per command) are not delayed by the 20 ms read
//! loop. If the second open fails, both sides share one handle behind a lock,
//! as before: sends then wait for the read in progress. `describe` names the
//! mode; J+21 checks that the second open works on Windows (WBT-4).

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::thread::{self, JoinHandle};
use std::time::Instant;

use bl_native_bt::Remedy;
use bl_native_hid::{BoardDevice, HidBackend, HidError, HidHandle, OutputPolicy, StdClock};

use super::{BtHidEvent, EventSink, OpenBoard};
use crate::error::NativeError;

/// Read timeout of the reader thread, so that a close is seen quickly.
const READ_TIMEOUT_MS: i32 = 20;

/// The `bluetooth` error, with its remedy, of a HID failure.
pub fn hid_error(command: &'static str, error: &HidError) -> NativeError {
    let remedy = match error {
        HidError::Init(_) => Remedy::UseLink,
        HidError::Open(_) => Remedy::RetryWithSync,
        HidError::Read(_) | HidError::Write { .. } => Remedy::Reconnect,
        HidError::EmptyReport => {
            return NativeError::invalid(command, error.to_string());
        }
    };
    NativeError::bluetooth(command, remedy, error.to_string())
}

type Device<H> = BoardDevice<H, StdClock>;
type Shared<H> = Arc<Mutex<Device<H>>>;

fn lock<H>(device: &Shared<H>) -> std::sync::MutexGuard<'_, Device<H>> {
    // A panic in a read or write leaves the device usable: the OS call is done.
    device.lock().unwrap_or_else(PoisonError::into_inner)
}

/// How the reader thread reaches the device.
enum ReadSide<H> {
    /// Its own handle: no lock shared with `send`.
    Own(Device<H>),
    /// The handle `send` uses too.
    Shared(Shared<H>),
}

impl<H: HidHandle> ReadSide<H> {
    fn read(&mut self) -> Result<Option<bl_native_hid::RawReport>, HidError> {
        match self {
            Self::Own(device) => device.read(READ_TIMEOUT_MS),
            Self::Shared(device) => lock(device).read(READ_TIMEOUT_MS),
        }
    }
}

/// An open board: a reader thread that emits reports, and `send`.
pub struct HidLink<H> {
    writer: Shared<H>,
    separate_writer: bool,
    stop: Arc<AtomicBool>,
    reader: Option<JoinHandle<()>>,
}

impl<H> HidLink<H> {
    /// Whether `send` has its own handle (`true`) or shares the reader's.
    #[must_use]
    pub fn has_separate_writer(&self) -> bool {
        self.separate_writer
    }
}

/// Opens the HID path `id` and starts the reader thread.
///
/// # Errors
/// The `bluetooth` error of the first open, or `invalid-argument` when the
/// reader thread cannot start.
pub fn open_link<B>(
    backend: &mut B,
    id: &str,
    origin: Instant,
    on_event: impl EventSink<BtHidEvent>,
) -> Result<HidLink<B::Handle>, NativeError>
where
    B: HidBackend,
    B::Handle: Send + 'static,
{
    let device = |handle| {
        BoardDevice::new(
            handle,
            StdClock::with_origin(origin),
            OutputPolicy::default(),
        )
    };
    let first = backend
        .open(id)
        .map_err(|e| hid_error("transport_open", &e))?;
    let (writer, mut read_side, separate_writer) = if let Ok(second) = backend.open(id) {
        let writer = Arc::new(Mutex::new(device(second)));
        (writer, ReadSide::Own(device(first)), true)
    } else {
        let shared = Arc::new(Mutex::new(device(first)));
        (shared.clone(), ReadSide::Shared(shared), false)
    };
    let stop = Arc::new(AtomicBool::new(false));
    let reader_stop = stop.clone();
    let reader = thread::Builder::new()
        .name("bl-hid-reader".into())
        .spawn(move || {
            while !reader_stop.load(Ordering::SeqCst) {
                match read_side.read() {
                    Ok(Some(report)) => on_event.emit(BtHidEvent::Report {
                        bytes: report.bytes,
                        t_us: report.t_us,
                    }),
                    Ok(None) => {}
                    Err(error) => {
                        if !reader_stop.load(Ordering::SeqCst) {
                            on_event.emit(BtHidEvent::Disconnected {
                                error: Some(hid_error("transport_open", &error)),
                            });
                        }
                        break;
                    }
                }
                if !separate_writer {
                    // Let `send` take the shared lock between reads.
                    thread::yield_now();
                }
            }
        })
        .map_err(|_| NativeError::invalid("transport_open", "cannot start the reader thread"))?;
    Ok(HidLink {
        writer,
        separate_writer,
        stop,
        reader: Some(reader),
    })
}

impl<H: HidHandle + Send + 'static> OpenBoard for HidLink<H> {
    fn describe(&self) -> &'static str {
        if self.has_separate_writer() {
            "bt-hid board (separate read and write handles)"
        } else {
            "bt-hid board (one shared handle)"
        }
    }

    fn send(&mut self, bytes: &[u8]) -> Result<&'static str, NativeError> {
        lock(&self.writer)
            .send(bytes)
            .map(bl_native_hid::OutputMethod::as_str)
            .map_err(|e| hid_error("transport_send", &e))
    }

    fn close(mut self: Box<Self>) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(reader) = self.reader.take() {
            let _ = reader.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::mpsc::{self, Receiver, Sender};
    use std::time::Duration;

    use bl_native_hid::HidDeviceInfo;

    use super::*;

    /// What a fake read returns once the test releases it.
    type ReadStep = Result<Vec<u8>, String>;

    /// A handle whose read blocks until the test releases it, as a real read
    /// blocks for its whole timeout.
    struct BlockingHandle {
        reads: Option<Receiver<ReadStep>>,
        /// Only the reading handle signals, so the signal ends with the reader.
        entered_read: Option<Sender<()>>,
        written: Arc<Mutex<Vec<Vec<u8>>>>,
    }

    impl HidHandle for BlockingHandle {
        fn read_timeout(&mut self, buf: &mut [u8], _timeout_ms: i32) -> Result<usize, String> {
            let Some(reads) = &self.reads else {
                return Ok(0);
            };
            if let Some(entered) = &self.entered_read {
                let _ = entered.send(());
            }
            match reads.recv() {
                Ok(Ok(bytes)) => {
                    buf[..bytes.len()].copy_from_slice(&bytes);
                    Ok(bytes.len())
                }
                Ok(Err(message)) => Err(message),
                Err(_) => Err("device gone".into()),
            }
        }

        fn write(&mut self, data: &[u8]) -> Result<(), String> {
            lock_vec(&self.written).push(data.to_vec());
            Ok(())
        }

        fn send_output_report(&mut self, _data: &[u8]) -> Result<(), String> {
            Err("unused".into())
        }
    }

    fn lock_vec(v: &Mutex<Vec<Vec<u8>>>) -> std::sync::MutexGuard<'_, Vec<Vec<u8>>> {
        v.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Opens hand out handles: the first one gets the read queue.
    struct FakeBackend {
        reads: Option<Receiver<ReadStep>>,
        entered_read: Sender<()>,
        written: Arc<Mutex<Vec<Vec<u8>>>>,
        opens_allowed: usize,
    }

    impl HidBackend for FakeBackend {
        type Handle = BlockingHandle;

        fn list_boards(&mut self) -> Result<Vec<HidDeviceInfo>, HidError> {
            Ok(Vec::new())
        }

        fn open(&mut self, _path: &str) -> Result<BlockingHandle, HidError> {
            if self.opens_allowed == 0 {
                return Err(HidError::Open("sharing violation".into()));
            }
            self.opens_allowed -= 1;
            let reads = self.reads.take();
            Ok(BlockingHandle {
                entered_read: reads.as_ref().map(|_| self.entered_read.clone()),
                reads,
                written: self.written.clone(),
            })
        }
    }

    #[derive(Clone, Default)]
    struct Events(Arc<Mutex<Vec<BtHidEvent>>>);

    impl EventSink<BtHidEvent> for Events {
        fn emit(&self, event: BtHidEvent) {
            self.0
                .lock()
                .unwrap_or_else(PoisonError::into_inner)
                .push(event);
        }
    }

    struct Rig {
        release: Sender<ReadStep>,
        entered_read: Receiver<()>,
        written: Arc<Mutex<Vec<Vec<u8>>>>,
        events: Events,
        link: Box<HidLink<BlockingHandle>>,
    }

    /// `blocking_reads` off: reads time out at once, with nothing read.
    fn rig_with(opens_allowed: usize, blocking_reads: bool) -> Rig {
        let (release, reads) = mpsc::channel();
        let (entered_tx, entered_read) = mpsc::channel();
        let written = Arc::new(Mutex::new(Vec::new()));
        let mut backend = FakeBackend {
            reads: blocking_reads.then_some(reads),
            entered_read: entered_tx,
            written: written.clone(),
            opens_allowed,
        };
        let events = Events::default();
        let link = open_link(&mut backend, "path", Instant::now(), events.clone())
            .expect("the first open succeeds");
        Rig {
            release,
            entered_read,
            written,
            events,
            link: Box::new(link),
        }
    }

    fn rig(opens_allowed: usize) -> Rig {
        rig_with(opens_allowed, true)
    }

    /// Guards against a deadlock, the bug this module fixes: a send that
    /// waits on the blocked read never returns.
    const DEADLOCK_GUARD: Duration = Duration::from_secs(10);

    #[test]
    fn send_completes_while_a_read_is_blocked() {
        let rig = rig(2);
        assert!(rig.link.has_separate_writer());
        assert_eq!(
            rig.link.describe(),
            "bt-hid board (separate read and write handles)"
        );
        rig.entered_read
            .recv_timeout(DEADLOCK_GUARD)
            .expect("the reader is inside a read");

        let (done_tx, done) = mpsc::channel();
        let Rig {
            mut link,
            release,
            written,
            ..
        } = rig;
        thread::spawn(move || {
            let sent = link.send(&[0x15, 0x00]).map_err(|e| e.to_string());
            let _ = done_tx.send((sent, link));
        });
        // The read is still blocked: nothing has been released yet.
        let (sent, link) = done
            .recv_timeout(DEADLOCK_GUARD)
            .expect("send did not wait for the read");
        assert_eq!(sent, Ok("WriteFile"));
        assert_eq!(*lock_vec(&written), vec![vec![0x15, 0x00]]);

        drop(release);
        link.close();
    }

    #[test]
    fn reports_reach_the_sink_and_close_ends_the_reader() {
        let rig = rig(2);
        rig.release
            .send(Ok(vec![0x20, 0x00, 0x00]))
            .expect("reader alive");
        // The first read entered, then the second one: the report was emitted.
        for _ in 0..2 {
            rig.entered_read
                .recv_timeout(DEADLOCK_GUARD)
                .expect("reader alive");
        }
        let events = rig.events.0.lock().map(|e| e.clone()).unwrap_or_default();
        assert!(matches!(
            events.as_slice(),
            [BtHidEvent::Report { bytes, .. }] if bytes == &vec![0x20, 0x00, 0x00]
        ));
        let Rig { link, release, .. } = rig;
        // Stop first, then end the blocked read: a close is not a disconnection.
        link.stop.store(true, Ordering::SeqCst);
        drop(release);
        link.close();
        assert_eq!(rig.events.0.lock().map_or(0, |e| e.len()), 1);
    }

    #[test]
    fn a_read_error_is_a_disconnection() {
        let rig = rig(2);
        rig.release
            .send(Err("device not connected".into()))
            .expect("reader alive");
        // The reader thread ends on the error and drops its handle.
        while rig.entered_read.recv_timeout(DEADLOCK_GUARD).is_ok() {}
        let Rig { link, events, .. } = rig;
        link.close();
        let events = events.0.lock().map(|e| e.clone()).unwrap_or_default();
        assert!(matches!(
            events.as_slice(),
            [BtHidEvent::Disconnected { error: Some(_) }]
        ));
    }

    #[test]
    fn a_failed_second_open_falls_back_to_one_shared_handle() {
        let mut rig = rig_with(1, false);
        assert!(!rig.link.has_separate_writer());
        assert_eq!(rig.link.describe(), "bt-hid board (one shared handle)");
        // The shared handle sends between two reads.
        assert_eq!(
            rig.link
                .send(&[0x12, 0x00, 0x32])
                .map_err(|e| e.to_string()),
            Ok("WriteFile")
        );
        assert_eq!(*lock_vec(&rig.written), vec![vec![0x12, 0x00, 0x32]]);
        rig.link.close();
    }

    #[test]
    fn the_first_open_failing_is_an_error() {
        let (_release, reads) = mpsc::channel();
        let (entered_read, _entered) = mpsc::channel();
        let mut backend = FakeBackend {
            reads: Some(reads),
            entered_read,
            written: Arc::new(Mutex::new(Vec::new())),
            opens_allowed: 0,
        };
        let error = open_link(&mut backend, "path", Instant::now(), Events::default())
            .err()
            .map(|e| e.to_string());
        assert!(error.is_some());
    }
}
