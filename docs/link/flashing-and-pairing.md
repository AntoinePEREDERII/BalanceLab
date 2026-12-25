# Flash the BalanceLab Link and pair the board

*Version française : [flashing-and-pairing.fr.md](flashing-and-pairing.fr.md).*

This guide turns an ESP32 board into a BalanceLab Link and checks it with the board, before the app's Link transport (#15) and the web flasher (#17) exist. It takes about 20 minutes. The J+21 steps LNK-11 to LNK-15 (`docs/hardware/test-plan-j21.md`) follow it.

BalanceLab is compatible with the Wii Balance Board. BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.

## 1. What you need

- **An original ESP32 board.** The board uses Bluetooth Classic, which only the original ESP32 has (ESP32-WROOM-32, WROVER, or a chip marked ESP32-D0WD). ESP32-S2, S3, C3, C6, H2 and ESP8266 boards (NodeMCU) **cannot** be used.

  | Board | Use | Status LED |
  |---|---|---|
  | WEMOS LOLIN32 Lite (or clone) | recommended | GPIO22 (the firmware default; to verify, LNK-11) |
  | ESP32-CAM on its ESP32-CAM-MB USB base | fallback | GPIO33: needs a build with that option (`firmware/esp32-link/README.md`) |
  | ESP32 DevKit (WROOM-32) | fine | often GPIO2: needs a build with that option |

- A USB **data** cable. Many cheap cables carry power only: if no serial port appears in step 3, try another cable.
- Python 3.10 or later, then in a terminal: `python -m pip install esptool pyserial` (esptool, GPL-2.0, and pyserial, BSD-3-Clause, are separate tools you install; neither is part of BalanceLab).
- The board, with fresh batteries.

## 2. Get the firmware

**From the browser (simplest).** Open the [web flasher](https://antoineperederii.github.io/BalanceLab/flasher.html) in Google Chrome or Microsoft Edge on a computer, plug the ESP32 in, click **Install** and pick its serial port. The page shows the firmware version, its commit and the image's SHA-256. It accepts an original ESP32 only. Then skip to section 5. Sections 3 and 4 are the command-line route, which also checks the chip first.

**From a release.** Each version on the [Releases](https://github.com/AntoinePEREDERII/BalanceLab/releases) page has the same kind of image, `balancelab-link-esp32.bin`, to flash at offset `0x0`. `info.json` beside it gives its version, its commit and its SHA-256. There is no release yet: until the first one, use the browser or CI.

**From CI.** The latest image comes from the `ci` workflow:

1. Open the repository's **Actions** tab, workflow **ci**, the latest successful run on `dev`.
2. Download the artifact **balancelab-link-firmware** and unzip it.
3. It contains `balancelab-link-esp32.bin`, the image to flash at offset `0x0`.

## 3. Find the serial port

Plug the ESP32 in.

- **Windows:** Device Manager → Ports (COM & LPT). A new `USB-SERIAL CH340 (COMx)` appears. Note `COMx`. If nothing appears, try another cable, then install the CH340 driver from the chip maker (WCH).
- **macOS:** `ls /dev/cu.*` shows a new `/dev/cu.usbserial-…` or `/dev/cu.wchusbserial…`.
- **Linux:** `/dev/ttyUSB0` (add yourself to the `dialout` group if access is refused).

Check that the chip is an original ESP32 (replace `COM5` with your port):

```bash
python -m esptool --port COM5 chip_id
```

Expected: a line `Chip is ESP32-D0WD…` (for example `ESP32-D0WDQ6 (revision v1.0)`). Anything else (`ESP32-C6`, `ESP32-S3`, `ESP8266`) cannot be a Link.

## 4. Flash

```bash
python -m esptool --chip esp32 --port COM5 -b 460800 write_flash 0x0 balancelab-link-esp32.bin
```

Expected: `Hash of data verified.` then `Hard resetting via RTS pin...`.

If esptool says `Failed to connect`: on an ESP32-CAM-MB base, hold the **IO0** button, press and release **RST**, release IO0, and run the command again. On a LOLIN32 Lite the USB chip resets the ESP32 by itself; try another cable or a lower speed (`-b 115200`).

## 5. Handshake

```bash
python tools/firmware/link-cli.py COM5 --log link-test.jsonl
```

Expected, within a second:

```
HELLO sent. Type 'help' for the commands.
… HELLO_ACK protocolVersion=1 firmwareVersion={'major': 0, 'minor': 1, 'patch': 0} linkAddress=… capabilities=3
```

The status LED lights while this session is open. A line `(dropped frame: …)` right after reset is the ESP32's boot banner and is harmless.

## 6. Pair the board

1. Type `scan 10`, then press the board's **SYNC** button (expected near the batteries; LNK-2 records where it is).
2. Within a few seconds a line `LINK_STATE state=found address=xx:xx:… name=Nintendo RVL-WBC-01` appears (the name may be empty). Note the address.
3. Type `connect <address>` (the default rule is `host-pin`: the PIN is the Link's own address reversed, PRT-14).
4. Expected: `LINK_STATE state=connecting`, `LINK_STATE state=pairing`, `LOG … pin reply (host address reversed)`, then `LINK_STATE state=connected`.
5. If it ends with `state=disconnected` instead, press SYNC again and type `connect <address> board-pin`. Note which rule worked: it settles PRT-14.

## 7. Live reports

The app's driver does this on its own; here it is by hand, for the check only.

- `out 11 10` turns the board's power LED on, `out 11 00` turns it off (PRT-10). This shows that commands reach the board.
- `out 12 04 34` asks for continuous reports in mode `0x34` (PRT-09). `REPORT_IN` lines with `report=34…` start to flow and change when you press the board. Type `quiet` to hide them; they are still counted and logged.

## 8. Reconnection

1. Switch the board off with its power button, wait 10 s, switch it on and press the power button again. Do not press SYNC.
2. Expected: `LOG … board connected to the Link` then `LINK_STATE state=connected`: the board found the Link by itself, thanks to the bond stored on the Link.

Type `quit` to leave. Keep `link-test.jsonl` for the J+21 report: it holds every message with the Link's timestamps.

## Troubleshooting

| Symptom | What to try |
|---|---|
| No serial port | Another USB cable (data, not charge-only); the CH340 driver on Windows. |
| `chip_id` shows ESP32-C6, S3, C3 or ESP8266 | This board cannot be a Link (no Bluetooth Classic). |
| No `HELLO_ACK` | Check the port name; unplug and replug; flash again. |
| `ERROR code=unsupported-version` | The app or the tool and the firmware speak different protocol versions: update the firmware. |
| `found` never appears | Press SYNC during the scan; batteries; scan longer (`scan 20`). |
| `disconnected` with a status after `pairing` | Try the other PIN rule (step 6.5); note the status number. |
| `ERROR code=not-connected` after `out` | The board is not connected yet: pair first. |
