# The virtual Link

The virtual Link emulates the BalanceLab Link dongle on top of simulated boards (spec §9). It speaks [Link serial protocol v1](serial-protocol.md) byte for byte, so the app can be built and tested without an ESP32 or a board. Everything it sends is simulated data.

It comes in two modes:

| Mode | Where | Used by |
|---|---|---|
| In memory | `VirtualLink` in `packages/simulator` | TypeScript tests of the Link transport (#15) |
| Over a pseudo-terminal (pty) | `tools/virtual-link/pty-bridge.py` + the `virtual-link` CLI | Rust tests of `bl-native-serial`, manual tests with a serial terminal |

The pty mode works on Linux and macOS. Windows has no pty: there, the Rust tests that need it are compiled out (`#[cfg(unix)]`), and the Link is tested on the hardware day.

## Behaviour

- **Session:** as the firmware's `link_session.c`. `HELLO` always gets `HELLO_ACK`; another protocol version is followed by `ERROR unsupported-version`, and only `HELLO` is accepted until a compatible one. Bad frames get `ERROR bad-frame`, unknown types `ERROR unknown-type`, Link-to-host types `ERROR bad-request`.
- **Bluetooth phases:** as the firmware's `link_bridge.c`.
  - `SCAN_START` gives `scanning`, one `found` per board, then `idle`. A scan during a scan restarts it.
  - `CONNECT` cancels a scan, then gives `connecting` and `connected`. With a PIN rule, `pairing` and a `LOG` "pin reply (… address reversed)" come halfway.
  - `DISCONNECT` closes the connection or cancels a pending one.
- **Simulator choices** (not firmware facts): 50 ms per `found`, 100 ms to connect, HCI status 0x04 for an unknown address, 0x08 out of range, 0x13 when the board powers itself off, 0x16 after `DISCONNECT`.
- **Boards:** at addresses `02:00:00:00:00:01`, `:02`, …, with the synthetic calibration of the default simulator profile. They answer `REPORT_OUT` like a real board (init sequence PRT-32, calibration reads, reporting modes); see `docs/protocol/verify-on-hardware.md` for the simulator assumptions.
- **Clock:** `REPORT_IN.tUs` counts µs since the Link's boot, which starts at 1 s.

## Running it over a pty

Node.js 26 runs the CLI directly from its TypeScript source (type stripping). Python 3 runs the bridge, with the standard library only.

```bash
python3 tools/virtual-link/pty-bridge.py -- \
  node packages/simulator/src/cli/virtual-link.ts --seed 1 --load-kg 70
# first line on stdout:
PTY /dev/pts/3
```

Open the printed device as a serial port. The baud rate is ignored. `--link PATH` also creates a symlink to the device, for a fixed name such as `/tmp/balancelab-link`. The bridge stops the CLI and exits on SIGTERM or SIGINT, and the CLI exits when its stdin closes.

From the package: `pnpm --filter @balancelab/simulator virtual-link -- --help`.

| CLI option | Default | Effect |
|---|---|---|
| `--seed N` | 1 | PRNG seed: same seed, same session |
| `--boards N` | 1 | boards in range, 0 to 9 |
| `--load-kg KG` | 0 | load on each board, spread evenly |
| `--firmware X.Y.Z` | 0.1.0 | firmware version in `HELLO_ACK`: `0.0.9` tests "update the firmware" |
| `--protocol N` | 1 | protocol version: `2` tests "update the app" |
| `--latency-ms MS` | 1 | serial latency of each message |
| `--drop-report-in P` | 0 | seeded probability of losing a `REPORT_IN` |
| `--connect-status HCI` | 0 | every `CONNECT` ends in `disconnected` with this status |
| `--silent` | off | the Link never answers (handshake timeout path) |

## Using it in the Rust tests

A `bl-native-serial` integration test starts the bridge, reads the device path from its first line, and opens that path with the crate's serial code. Run it from the repository root, after `pnpm install`.

```rust
#[cfg(unix)]
#[test]
fn hello_over_the_virtual_link() {
    use std::io::{BufRead, BufReader};
    use std::process::{Command, Stdio};

    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
    let mut bridge = Command::new("python3")
        .current_dir(root)
        .args(["tools/virtual-link/pty-bridge.py", "--", "node",
               "packages/simulator/src/cli/virtual-link.ts", "--seed", "1"])
        .stdout(Stdio::piped())
        .spawn()
        .expect("python3 and node must be on PATH");
    let mut line = String::new();
    BufReader::new(bridge.stdout.take().unwrap()).read_line(&mut line).unwrap();
    let path = line.trim().strip_prefix("PTY ").expect("PTY <path>");

    // Open `path` with the crate's serial port code, send the HELLO frame of
    // firmware/esp32-link/protocol/vectors.json, and expect HELLO_ACK.

    bridge.kill().ok();
    bridge.wait().ok();
}
```

- The frames to send and expect are in the shared test vectors, so the Rust test needs no codec of its own.
- The bridge holds the device's client end open, so a test can close and reopen the port, as the app does after an unplug. While no client reads, the Link's output stays queued in the pty: after a reopen, the test first reads stale `REPORT_IN`s (the decoder resynchronises on the next `0x00`). Send `DISCONNECT` before closing, or skip the backlog.
- To test reconnection, start the CLI with `--drop-report-in` or `--connect-status`.

The TypeScript test `packages/simulator/src/cli/virtual-link-pty.test.ts` runs the same path in CI (Linux): handshake, connect with a PIN, and a status report through the pty.
