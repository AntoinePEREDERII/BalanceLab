# Link transports (app side)

The app reaches a board behind the BalanceLab Link through two Transport kinds (spec §6.3):

| Kind | Where | Port |
|---|---|---|
| `link-serial` | desktop app | `createTauriLinkPort`: the `transport_*` Tauri commands, kind `link-serial`, on `crates/bl-native-serial` |
| `link-webserial` | web build, Chrome and Edge on a computer | `createWebSerialPort` over `navigator.serial` (`requestLinkPort` lists the known USB-to-UART bridges) |

Both are `LinkTransport` (`packages/transport/src/link/`). Only the port differs.

## Layers

- **Port (`LinkPort`):** opens the serial port at 921600 baud, 8N1 ([serial protocol](serial-protocol.md) §1), and moves bytes. The Rust side does not decode frames: the TypeScript codec of `packages/link-protocol`, checked against the firmware through the shared vectors, is the only host implementation.
- **Session (`LinkSession`):** runs the steps of serial-protocol.md §5. It sends `0x00`, then `HELLO` with up to 3 retries 1 s apart, and runs the version gate (§6). It also handles scans, `CONNECT`, `DISCONNECT`, `REPORT_OUT`, and the `REPORT_IN` stream with the Link clock. Frame errors before the first `HELLO_ACK` are the ESP32 ROM banner (`firmware/esp32-link/README.md`): they are counted in `diagnostics.framesIgnoredBeforeHello` and never shown.
- **Transport (`LinkTransport`):** opening it runs the session, then connects the board. It sends `CONNECT` to `boardAddress` with the host PIN by default (PRT-14). Without an address, it waits for a paired board to connect by itself. Reports carry `clock: 'link'`.

## Errors (spec §11)

`LinkError.kind` tells the UI what to offer:

| Kind | Meaning | Remedy |
|---|---|---|
| `port` | the port could not be opened (missing, busy) | plug the Link in, close the other program |
| `no-answer` | no `HELLO_ACK` after 4 tries | wrong port, or not a Link: flash it |
| `firmware-outdated` | older protocol or firmware than the app needs | open the web flasher (`webFlasherUrl`, issue #96) |
| `app-outdated` | the Link speaks a newer protocol | update BalanceLab |
| `connect-failed` | `CONNECT` ended in `disconnected`; `status` is the HCI status | press SYNC, retry |
| `unplugged` | the port went away while open | plug it back; `open` again reopens the port |

On the desktop, a native serial error arrives as `NativeError` kind `serial`, with remedy `plugInLink`, `closeOtherApp` or `replugLink`.

The connection screen turns these kinds into connection problems (`toConnectionProblem` in `packages/ui/src/connection/problems.ts`):
- `firmware-outdated` becomes `link-firmware-outdated`, whose button opens `webFlasherUrl()` in the app language. The desktop app opens it in the system browser through the Tauri opener plugin, whose capability allows only BalanceLab's own pages. The web demo opens it in a new tab.
- `app-outdated` becomes `link-app-outdated`, whose button opens the releases page.
- `port`, `no-answer` and `unplugged` become `link-not-found`; `connect-failed` and `connect-timeout` become `board-not-answering`.

The web demo builds its Link path with `webSerialLink(navigator.serial)`. A closed port picker is `link-not-found`. The desktop app builds it with `tauriSerialLink(api)` (#117): the Link card lists `transport_list`, Link bridges first, and connects to the chosen port. With no port, the result is `link-not-found`. If `transport_list` itself fails, the card says so with the reason, and connecting without a choice fails with `link-not-found` and that reason in the error message. A native `serial` error with remedy `closeOtherApp` becomes `link-port-busy`.

When the board drops, the state goes to `disconnected` and the port stays open, so the next `open` reconnects quickly. If the Link kept a connection across a port glitch, `CONNECT` gets `ERROR busy`. The session then sends `DISCONNECT` once and tries again.

## Tests

- **TypeScript:** `packages/simulator/src/link-transport.test.ts` runs both kinds against the in-memory virtual Link, with the shared Transport contract suite. `link-serial` goes through a fake of the Tauri commands; `link-webserial` goes through a fake `SerialPort` with web streams.
- **Rust:** `crates/bl-native-serial/tests/virtual_link.rs` opens the virtual Link over a pty ([virtual Link](virtual-link.md)) on Linux and macOS. The frames it sends and expects come from the shared vectors. macOS refuses to set a speed on a pty (ENOTTY). On that error only, `LinkPort::open` opens the port again without setting a speed, and reports it through `ByteSink::notice`. The desktop app forwards it as a `notice` event, and the session keeps it in `diagnostics.portNotices`. A real adapter that took this path would show it there, which explains a Link that does not answer.
- **Hardware:** J+21 steps SET-2, LNK-1 to LNK-10, MAC-1 and MAC-7 (`docs/hardware/test-plan-j21.md`).
