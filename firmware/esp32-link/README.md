# BalanceLab Link firmware

Firmware for the BalanceLab Link: an **original ESP32** (ESP32-WROOM-32, WROVER or a chip marked ESP32-D0WD) that bridges the board's Bluetooth Classic link to USB serial. ESP32-S2/S3/C3/C6/H2 and ESP8266 boards cannot be used: they have no Bluetooth Classic.

- **Serial protocol:** v1, specified in [`docs/link/serial-protocol.md`](../../docs/link/serial-protocol.md) (ADR-004). The app's side is `packages/link-protocol`.
- **Bluetooth stack:** ESP-IDF Bluedroid, Classic HID host ([ADR-002](../../docs/adr/0002-link-firmware-stack.md)).
- **Issue:** #13.

## State

| Part | Status |
|---|---|
| Protocol codec, frame reader, UTF-8 checks (`components/link_protocol`) | done, host-tested against the shared vectors |
| Serial session: HELLO / HELLO_ACK, version check, bad-frame errors | done, host-tested |
| Bluetooth bridge logic (`components/link_bridge`): scan, connect, PIN rules (PRT-14), REPORT_IN / REPORT_OUT, reconnection | done, host-tested with a fake stack |
| Bluedroid glue (`main/bt_bluedroid.c`), UART0 at 921600 baud, status LED | built in CI, not yet run on a board: J+21 steps LNK-11 to LNK-15 |

## Layout

```
components/link_protocol/   portable C: codec (link_protocol.h) and session (link_session.h)
components/link_bridge/     portable C: Bluetooth bridge logic (link_bridge.h)
main/                       ESP-IDF app: UART, LED, Bluedroid glue; Kconfig options
protocol/vectors.json       shared test vectors (generated, see the protocol spec)
test/host/                  host-side tests: run.sh builds them with sanitizers
```

## Build and test

```bash
firmware/esp32-link/test/host/run.sh          # host tests, no ESP-IDF needed (cc + python3)
tools/firmware/setup-idf.sh                   # installs the pinned ESP-IDF, once
eval "$(tools/firmware/setup-idf.sh --print-env)"
idf.py -C firmware/esp32-link -B build/link build
```

The random round-trip test prints its seed; replay a failure with `LINK_TEST_SEED=<n> firmware/esp32-link/test/host/run.sh`.

CI runs both in the `firmware` job and uploads `balancelab-link-firmware` to the run: `balancelab-link-esp32.bin` (one image, flashed at `0x0`) and the app image.

To flash it and pair a board, see [`docs/link/flashing-and-pairing.md`](../../docs/link/flashing-and-pairing.md) (French: [`flashing-and-pairing.fr.md`](../../docs/link/flashing-and-pairing.fr.md)). `tools/firmware/link-cli.py` talks protocol v1 from a terminal; `--self-test` checks its codec on the shared vectors.

## Boards

The build targets the plain `esp32` chip with 4 MB of flash. Serial uses UART0 (GPIO1 TX, GPIO3 RX), which every ESP32 board wires to its USB-serial chip.

| Board | Status LED (`idf.py menuconfig` → BalanceLab Link) | Notes |
|---|---|---|
| WEMOS LOLIN32 Lite (and clones) | GPIO22, active-low (default) | Owner's primary Link board. CH340 USB-serial. |
| ESP32-CAM (AI-Thinker) on an ESP32-CAM-MB base | GPIO33, active-low | Fallback. The MB base provides the USB-serial chip. |
| ESP32 DevKit (WROOM-32) | often GPIO2, active-high | Check the board's schematic. |

The LED pins are `verify` until checked on the owner's boards (J+21 plan). The LED lights while a host has an open session (a compatible `HELLO`).

UART0 carries protocol frames only: the text console and the bootloader log are off. The ESP32 ROM still prints a short banner at 115200 baud after reset; the host drops it as bad frames, then sends `HELLO`.
