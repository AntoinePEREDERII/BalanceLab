//! macOS backend: the experimental `IOBluetooth` path of ADR-005, off by default.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::thread;
use std::time::Instant;

use bl_native_bt::BtAddress;
use bl_native_bt::direct::{DirectError, MacosBtSettings, SessionClock};
use bl_native_bt::macos::{self, SessionEvent, SessionHandle};

use super::{BtDevice, BtHidEvent, EventSink, OpenBoard, PairingResult, PairingStepEvent};
use crate::error::NativeError;

fn settings(enabled: bool) -> MacosBtSettings {
    MacosBtSettings {
        enabled,
        ..MacosBtSettings::default()
    }
}

fn address(command: &'static str, text: &str) -> Result<BtAddress, NativeError> {
    text.parse()
        .map_err(|error| NativeError::from_direct(command, &DirectError::from(error)))
}

/// `bt_scan` on macOS: paired boards, then an inquiry (ADR-005).
///
/// # Errors
/// The `bluetooth` error, `enableSetting` when the option is off.
pub fn scan(macos_direct: bool) -> Result<Vec<BtDevice>, NativeError> {
    macos::scan(&settings(macos_direct))
        .map(|boards| {
            boards
                .into_iter()
                .map(|board| BtDevice::new(board.address.to_string(), board.name, board.paired))
                .collect()
        })
        .map_err(|error| NativeError::from_direct("bt_scan", &error))
}

/// The `cancelled` pairing error when `bt_pair_cancel` was called (#85).
fn check_cancel(cancel: &AtomicBool) -> Result<(), NativeError> {
    if cancel.load(Ordering::SeqCst) {
        let error = bl_native_bt::PairingError {
            failure: bl_native_bt::PairingFailure::Cancelled,
            last_error: None,
            diagnostics: Vec::new(),
        };
        return Err(NativeError::from_pairing("bt_pair", &error));
    }
    Ok(())
}

/// `bt_pair` on macOS: one PIN attempt with the SYNC variant (PRT-14).
///
/// # Errors
/// The `bluetooth` error; `PairingTimeout` says whether macOS asked for the PIN.
pub fn pair(
    address_text: &str,
    macos_direct: bool,
    on_step: &impl EventSink<PairingStepEvent>,
    cancel: &AtomicBool,
) -> Result<PairingResult, NativeError> {
    let settings = settings(macos_direct);
    settings
        .ensure_enabled()
        .map_err(|error| NativeError::from_direct("bt_pair", &error))?;
    let board = address("bt_pair", address_text)?;
    check_cancel(cancel)?;
    on_step.emit(PairingStepEvent::Found);
    on_step.emit(PairingStepEvent::Authenticating {
        pin_source: settings.pin_source.as_str(),
        attempt: 1,
    });
    // The IOBluetooth pairing itself cannot be interrupted from here; a cancel
    // during it takes effect when it returns (#85).
    macos::pair(&settings, board).map_err(|error| NativeError::from_direct("bt_pair", &error))?;
    check_cancel(cancel)?;
    on_step.emit(PairingStepEvent::Paired);
    Ok(PairingResult {
        address: board.to_string(),
        pin_source: Some(settings.pin_source.as_str()),
        auth_attempts: 1,
        diagnostics: Vec::new(),
        hid_path: None,
    })
}

struct MacosBoard {
    session: SessionHandle,
    closing: Arc<AtomicBool>,
}

impl OpenBoard for MacosBoard {
    fn send(&mut self, bytes: &[u8]) -> Result<&'static str, NativeError> {
        self.session
            .send(bytes)
            .map(|()| "l2cap")
            .map_err(|error| NativeError::from_direct("transport_send", &error))
    }

    fn close(self: Box<Self>) {
        self.closing.store(true, Ordering::SeqCst);
        self.session.close();
    }
}

/// `transport_open` `bt-hid` on macOS: L2CAP channels `0x11`/`0x13` (PRT-21).
///
/// # Errors
/// The `bluetooth` error.
pub fn open(
    id: &str,
    macos_direct: bool,
    origin: Instant,
    on_event: impl EventSink<BtHidEvent>,
) -> Result<Box<dyn OpenBoard>, NativeError> {
    let board = address("transport_open", id)?;
    let (events, inbox) = mpsc::channel();
    let session = macos::open(
        &settings(macos_direct),
        board,
        SessionClock::with_origin(origin),
        events,
    )
    .map_err(|error| NativeError::from_direct("transport_open", &error))?;
    let closing = Arc::new(AtomicBool::new(false));
    let quiet = closing.clone();
    thread::Builder::new()
        .name("bl-macos-bt-events".into())
        .spawn(move || {
            for event in inbox {
                match event {
                    SessionEvent::Report(report) => on_event.emit(BtHidEvent::Report {
                        bytes: report.bytes,
                        t_us: report.t_us,
                    }),
                    SessionEvent::Closed { .. } => {
                        if !quiet.load(Ordering::SeqCst) {
                            on_event.emit(BtHidEvent::Disconnected {
                                error: Some(NativeError::from_direct(
                                    "transport_open",
                                    &DirectError::ConnectionLost,
                                )),
                            });
                        }
                        break;
                    }
                }
            }
        })
        .map_err(|_| NativeError::from_direct("transport_open", &DirectError::ConnectionLost))?;
    Ok(Box::new(MacosBoard { session, closing }))
}
