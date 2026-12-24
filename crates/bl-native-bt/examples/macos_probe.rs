//! J+21 probe for the experimental macOS Bluetooth path (issue #19, ADR-0005).
//!
//! Exercises `bl_native_bt::macos` without the app, from Terminal:
//!
//! ```text
//! cargo run -p bl-native-bt --example macos_probe -- scan
//! cargo run -p bl-native-bt --example macos_probe -- pair 00:1E:35:AA:BB:CC [--board-pin]
//! cargo run -p bl-native-bt --example macos_probe -- stream 00:1E:35:AA:BB:CC [seconds] [hex…]
//! ```
//!
//! `stream` sends a status request (`15 00`, PRT-24), then each extra hex argument as an
//! output report, and prints every input report as `t_us hex`. A `20 …` line proves
//! that input reports reach user space (ADR-0005, E5). The probe knows no protocol:
//! the J+21 plan gives the bytes to send, from the dossier.
//! macOS asks Terminal, not this binary, for the Bluetooth permission.

#[cfg(target_os = "macos")]
fn main() -> std::process::ExitCode {
    use std::process::ExitCode;
    use std::sync::mpsc;
    use std::time::{Duration, Instant};

    use bl_native_bt::direct::{DirectError, MacosBtSettings, SessionClock};
    use bl_native_bt::macos::{self, SessionEvent};
    use bl_native_bt::{BtAddress, PinSource};

    fn run(args: &[String]) -> Result<(), DirectError> {
        let mut settings = MacosBtSettings {
            enabled: true,
            ..MacosBtSettings::default()
        };
        if args.iter().any(|arg| arg == "--board-pin") {
            settings.pin_source = PinSource::BoardAddressReversed;
        }
        let address = || -> Result<BtAddress, DirectError> {
            Ok(args
                .get(1)
                .map_or("", String::as_str)
                .parse::<BtAddress>()?)
        };
        match args.first().map(String::as_str) {
            Some("scan") => {
                println!("Scanning; press SYNC on the board now.");
                for board in macos::scan(&settings)? {
                    println!("{} {} paired={}", board.address, board.name, board.paired);
                }
                Ok(())
            }
            Some("pair") => {
                println!("Pairing; press SYNC on the board now.");
                macos::pair(&settings, address()?)?;
                println!("Paired.");
                Ok(())
            }
            Some("stream") => {
                let seconds = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(10u64);
                let (events, inbox) = mpsc::channel();
                let session = macos::open(&settings, address()?, SessionClock::start(), events)?;
                println!("Channels 0x11 and 0x13 open.");
                session.send(&[0x15, 0x00])?;
                for text in args.iter().skip(3).filter(|arg| !arg.starts_with("--")) {
                    session.send(&parse_hex(text)?)?;
                }
                let deadline = Instant::now() + Duration::from_secs(seconds);
                let mut count = 0u32;
                while let Some(left) = deadline.checked_duration_since(Instant::now()) {
                    match inbox.recv_timeout(left) {
                        Ok(SessionEvent::Report(report)) => {
                            count += 1;
                            let hex: Vec<String> =
                                report.bytes.iter().map(|b| format!("{b:02x}")).collect();
                            println!("{} {}", report.t_us, hex.join(" "));
                        }
                        Ok(SessionEvent::Closed { psm }) => {
                            println!("Channel {psm:#06x} closed.");
                            break;
                        }
                        Err(_) => break,
                    }
                }
                println!("{count} input reports in {seconds} s.");
                session.close();
                Ok(())
            }
            _ => {
                eprintln!(
                    "usage: macos_probe scan | pair ADDR [--board-pin] | stream ADDR [s] [hex…]"
                );
                Ok(())
            }
        }
    }

    fn parse_hex(text: &str) -> Result<Vec<u8>, DirectError> {
        let bad = || DirectError::Framing(format!("not a hex report: {text:?}"));
        let digits: Vec<char> = text.chars().filter(|c| !c.is_whitespace()).collect();
        if digits.is_empty() || !digits.len().is_multiple_of(2) {
            return Err(bad());
        }
        digits
            .chunks(2)
            .map(|pair| {
                let byte: String = pair.iter().collect();
                u8::from_str_radix(&byte, 16).map_err(|_| bad())
            })
            .collect()
    }

    let args: Vec<String> = std::env::args().skip(1).collect();
    match run(&args) {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("error: {error} (remedy: {:?})", error.remedy());
            ExitCode::FAILURE
        }
    }
}

#[cfg(not(target_os = "macos"))]
fn main() {
    eprintln!("macos_probe runs on macOS only.");
}
