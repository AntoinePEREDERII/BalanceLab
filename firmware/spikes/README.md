# Link firmware stack spike (issue #11)

Two throw-away prototypes that compare Bluetooth stacks for the BalanceLab Link. The decision and the evidence are in [ADR-002](../../docs/adr/0002-link-firmware-stack.md). The real firmware is issue #13; it starts from prototype B.

> The Link needs an **original ESP32** (ESP32-WROOM-32, ESP32-WROVER, or a chip marked ESP32-D0WD). The board uses Bluetooth Classic, which ESP32-S2, S3, C3, C6, H2 and the ESP8266 do not have.

| Folder | Stack | Status |
|---|---|---|
| `bluedroid-hidh/` | ESP-IDF Bluedroid, Classic HID host | **Chosen** (option B) |
| `bluepad32-raw/` | Bluepad32 4.2.0 on BTstack | Fallback for the J+21 comparison only. BTstack's license forbids commercial use; its sources are fetched outside this repository. |
| `common/spike_console/` | Text console shared by both, with host-side tests | Spike only. Not the Link serial protocol v1 (#12). |

## Build

```bash
tools/firmware/setup-idf.sh          # installs the pinned ESP-IDF for esp32, once
firmware/spikes/build.sh             # host tests, then prototype B, with its size
firmware/spikes/build.sh --with-bluepad32   # also prototype A (pulls BTstack, see below)
```

`--with-bluepad32` builds with ESP-IDF v5.4.5, the last version Bluepad32 4.2.0 supports (override with `BL_IDF_VERSION`); prototype B uses the pinned version.

By default only MIT and Apache-2.0 code is fetched and built. `--with-bluepad32` runs `tools/firmware/fetch-bluepad32.sh`, which clones Bluepad32 4.2.0 and BTstack into `~/.balancelab/deps/` (nothing lands in the repository). BTstack's license allows only non-commercial use: use this option only to compare the stacks.

## Flash and try (needs an original ESP32)

```bash
eval "$(tools/firmware/setup-idf.sh --print-env)"
cd firmware/spikes/bluedroid-hidh
idf.py -p /dev/ttyUSB0 flash monitor -b 921600   # Windows: -p COM5
```

Commands, one per line:

| Type | Does |
|---|---|
| `s` | Scan for about 10 s. Each device found prints `F <address> <class> <name>`. |
| `c AA:BB:CC:DD:EE:FF` | Connect (prototype B only; Bluepad32 connects by itself during a scan). |
| `p host` / `p board` | PIN rule for legacy pairing: host or board address reversed (PRT-14, verify). Prototype B only. |
| `o 12 04 34` | Send a raw output report, report ID first. This example asks for continuous reporting mode `0x34` (PRT-09, verify). `o 11 10` / `o 11 00` turn the power LED on and off (PRT-10). |
| `d` | Disconnect. |

The Link prints `I <microseconds> <bytes…>` for every raw input report (report ID first), `L …` for state changes and `E …` for errors. The checks to run are LNK-S1…LNK-S4 in [`docs/hardware/test-plan-j21.md`](../../docs/hardware/test-plan-j21.md).
