//! `bl-native-serial` against the virtual Link over a pseudo-terminal
//! (`docs/link/virtual-link.md`). Unix only: Windows has no pty, and the Link is
//! tested there on the hardware day. Needs `python3` and Node.js 26 on PATH, and
//! `pnpm install` done, as in CI.
#![cfg(unix)]

use std::error::Error;
use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::time::{Duration, Instant};

use bl_native_serial::{ByteSink, LinkPort, PTY_FALLBACK_NOTICE, SerialError};

type TestResult = Result<(), Box<dyn Error>>;

const ROOT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");

enum Event {
    Data(Vec<u8>),
    Lost,
}

struct ToChannel(Sender<Event>);

impl ByteSink for ToChannel {
    fn data(&self, bytes: &[u8]) {
        let _ = self.0.send(Event::Data(bytes.to_vec()));
    }
    fn lost(&self, _: SerialError) {
        let _ = self.0.send(Event::Lost);
    }
}

/// [`ToChannel`] that also keeps the port's notices.
struct WithNotices(ToChannel, Sender<String>);

impl ByteSink for WithNotices {
    fn data(&self, bytes: &[u8]) {
        self.0.data(bytes);
    }
    fn lost(&self, error: SerialError) {
        self.0.lost(error);
    }
    fn notice(&self, text: &str) {
        let _ = self.1.send(text.to_owned());
    }
}

/// The virtual Link CLI behind `tools/virtual-link/pty-bridge.py`; killed on drop.
struct VirtualLink {
    child: Child,
    path: String,
}

impl VirtualLink {
    fn start() -> Result<Self, Box<dyn Error>> {
        let mut child = Command::new("python3")
            .current_dir(ROOT)
            .args([
                "tools/virtual-link/pty-bridge.py",
                "--",
                "node",
                "packages/simulator/src/cli/virtual-link.ts",
                "--seed",
                "1",
            ])
            .stdout(Stdio::piped())
            .spawn()?;
        let stdout = child.stdout.take().ok_or("no stdout")?;
        let mut line = String::new();
        BufReader::new(stdout).read_line(&mut line)?;
        let path = line
            .trim()
            .strip_prefix("PTY ")
            .ok_or_else(|| format!("expected `PTY <path>`, got {line:?}"))?
            .to_owned();
        Ok(Self { child, path })
    }

    fn stop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Drop for VirtualLink {
    fn drop(&mut self) {
        self.stop();
    }
}

/// A frame of the shared test vectors, by name.
fn vector(name: &str) -> Result<Vec<u8>, Box<dyn Error>> {
    let text =
        std::fs::read_to_string(format!("{ROOT}/firmware/esp32-link/protocol/vectors.json"))?;
    let json: serde_json::Value = serde_json::from_str(&text)?;
    let frame = json["valid"]
        .as_array()
        .and_then(|v| v.iter().find(|x| x["name"] == name))
        .and_then(|x| x["frame"].as_str())
        .ok_or_else(|| format!("no vector {name}"))?;
    Ok((0..frame.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&frame[i..i + 2], 16))
        .collect::<Result<_, _>>()?)
}

/// COBS-decodes one frame (delimiter excluded): enough to read the message type.
fn cobs_decode(frame: &[u8]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut i = 0;
    while i < frame.len() {
        let code = usize::from(frame[i]);
        let end = (i + code).min(frame.len());
        out.extend_from_slice(&frame[i + 1..end]);
        i = end;
        if code < 0xff && i < frame.len() {
            out.push(0);
        }
    }
    out
}

/// Message types of the frames received until `until` is among them, or the deadline.
fn read_types(events: &Receiver<Event>, until: u8, within: Duration) -> Vec<u8> {
    let deadline = Instant::now() + within;
    let mut buffer = Vec::new();
    let mut types = Vec::new();
    while !types.contains(&until) {
        let left = deadline.saturating_duration_since(Instant::now());
        match events.recv_timeout(left) {
            Ok(Event::Data(bytes)) => buffer.extend(bytes),
            Ok(Event::Lost) | Err(_) => break,
        }
        while let Some(end) = buffer.iter().position(|b| *b == 0) {
            let frame: Vec<u8> = buffer.drain(..=end).collect();
            if let Some(t) = cobs_decode(&frame[..end]).first() {
                types.push(*t);
            }
        }
    }
    types
}

#[test]
fn hello_gets_hello_ack_over_the_pty() -> TestResult {
    let link = VirtualLink::start()?;
    let (tx, rx) = channel();
    let (notice_tx, notices) = channel();
    let mut port = LinkPort::open(&link.path, WithNotices(ToChannel(tx), notice_tx))?;
    port.write(&[0x00])?; // resynchronise (serial-protocol.md §5)
    port.write(&vector("hello")?)?;
    let types = read_types(&rx, 0x81, Duration::from_secs(10));
    assert!(types.contains(&0x81), "no HELLO_ACK, got types {types:?}");
    port.close();
    // Linux sets 921600 on a pty; macOS refuses it (ENOTTY) and the port says so.
    let notices: Vec<String> = notices.try_iter().collect();
    if cfg!(target_os = "macos") {
        assert_eq!(notices, [PTY_FALLBACK_NOTICE]);
    } else {
        assert!(notices.is_empty(), "unexpected notices {notices:?}");
    }
    Ok(())
}

#[test]
fn the_port_reopens_after_close() -> TestResult {
    let link = VirtualLink::start()?;
    for _ in 0..2 {
        let (tx, rx) = channel();
        let mut port = LinkPort::open(&link.path, ToChannel(tx))?;
        port.write(&[0x00])?;
        port.write(&vector("hello")?)?;
        assert!(read_types(&rx, 0x81, Duration::from_secs(10)).contains(&0x81));
        port.close();
    }
    Ok(())
}

#[test]
fn a_command_before_hello_gets_an_error() -> TestResult {
    let link = VirtualLink::start()?;
    let (tx, rx) = channel();
    let mut port = LinkPort::open(&link.path, ToChannel(tx))?;
    port.write(&[0x00])?;
    port.write(&vector("scan-start")?)?;
    // link_session.c: any command before HELLO gets ERROR bad-request (0x88).
    assert!(read_types(&rx, 0x88, Duration::from_secs(10)).contains(&0x88));
    port.close();
    Ok(())
}

#[test]
fn losing_the_link_is_reported() -> TestResult {
    let mut link = VirtualLink::start()?;
    let (tx, rx) = channel();
    let port = LinkPort::open(&link.path, ToChannel(tx))?;
    link.stop(); // the pty goes away, as when the Link is unplugged
    let deadline = Instant::now() + Duration::from_secs(10);
    let mut lost = false;
    while !lost && Instant::now() < deadline {
        lost = matches!(rx.recv_timeout(Duration::from_secs(1)), Ok(Event::Lost));
    }
    assert!(lost, "the reader did not report the lost port");
    port.close();
    Ok(())
}
