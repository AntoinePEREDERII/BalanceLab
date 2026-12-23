# ADR-002: Bluetooth stack of the BalanceLab Link firmware

- **Status:** accepted when merged; the J+21 checks in section 6 confirm it on real hardware
- **Date:** 2026-12-18
- **Issue:** #11
- **Spec:** §7.2 (the Link), §8.3 (PRT-13, PRT-14), §20 (risks)
- **Prototypes:** `firmware/spikes/` (see its README)

## Context

The Link is an original ESP32 (WROOM-32, WROVER, D0WD) that bridges the board's Bluetooth Classic HID link to USB serial. The board uses BR/EDR, so ESP32-S2/S3/C3/C6/H2 and ESP8266 cannot be used. Spec §7.2 wants a **transparent bridge**: raw input reports go to the host with a `u64` microsecond timestamp, raw output reports come from the host, and the host's TypeScript driver does everything else (architecture invariant 1: every path carries the same raw reports). `BOARD_SAMPLE` exists only as a degraded fallback.

Two stacks were proposed:

- **A. Bluepad32** (Apache-2.0) on **BTstack** (BlueKitchen), running on the ESP32 controller through VHCI.
- **B. ESP-IDF Bluedroid** with its Classic HID host profile (Apache-2.0).

No real board is available before 2027-01-06, so this spike compares the stacks on what can be shown without one: the APIs, the licenses, two prototypes that build, their size, and the maintenance picture. Everything that needs the board is listed in section 6.

## What was built

| | A. `firmware/spikes/bluepad32-raw` | B. `firmware/spikes/bluedroid-hidh` |
|---|---|---|
| Stack version | Bluepad32 **4.2.0** (latest stable tag; 5.0.0-beta1 needs ESP-IDF ≥ 5.5), BTstack from its submodule | ESP-IDF **v5.4.5** Bluedroid, `CONFIG_BT_HID_HOST_ENABLED` |
| How it gets raw input | Bluepad32's platform API only gives parsed, calibrated values. The prototype wraps the device's internal `report_parser.parse_input_report` once the board is ready, forwards the raw report, then calls Bluepad32's parser. | `ESP_HIDH_DATA_IND_EVT` hands over each interrupt-channel input report as bytes. The prototype forwards them unchanged. |
| How it sends raw output | `uni_hid_device_send_intr_report()` with the `0xA2` header, scheduled on the BTstack run loop (BTstack is single-threaded). | `esp_bt_hid_host_send_data()`: DATA \| OUTPUT on the interrupt channel, report ID first (PRT-21 in the dossier PR #47). |
| Pairing PIN (PRT-14, verify) | Bluepad32 answers every non-keyboard PIN request with the **host** address reversed. Not selectable. | `ESP_BT_GAP_PIN_REQ_EVT` → `esp_bt_gap_pin_reply()` with 6 binary bytes. Host or board address reversed, selectable at run time (`p host` / `p board`), as the dossier asks. SSP is off. |
| Reconnection | Bluepad32 stores link keys and accepts incoming connections from known devices. | Scan mode set to connectable; `ESP_HIDH_OPEN_EVT` reports `is_orig = false` when the board connects by itself. |
| Who drives the board | **Bluepad32 does.** Its Wii parser reads the extension ID and calibration, sets reporting mode `0x34`, sets LEDs. The host would share the board with it. | **The host does.** Bluedroid opens the channels; it never talks Wii protocol. |

Both prototypes share a spike-only text console (`firmware/spikes/common/spike_console`, not the Link protocol v1 of #12) so a person can drive a board from a serial monitor: `s` scan, `c <addr>` connect, `o <hex>` output report, `I <tUs> <hex>` input report.

### Build evidence

Built in a cloud session on 2026-12-18 with `firmware/spikes/build.sh --with-bluepad32` (without the flag, only prototype B is fetched and built), after `tools/firmware/setup-idf.sh` installed ESP-IDF v5.4.5 (esp32 target only, about 1.5 min on a fresh machine, instant on a second run):

| Size (bytes) | A. Bluepad32 4.2.0 | B. Bluedroid HID host |
|---|---|---|
| Application `.bin` | 639,024 | 642,192 |
| Flash code (`.text`) | 398,534 | 417,966 |
| Flash data (`.rodata`) | 121,560 | 105,720 |
| IRAM | 99,058 (75.6 %) | 98,762 (75.4 %) |
| DRAM (`.data` + `.bss`) | 61,928 (49.7 %) | 36,748 (29.5 %) |

Both fit a 4 MB flash with a single 1.5 MB app partition at 42 % use. Size does not separate the options. Bluedroid leaves 25 KB more DRAM.

The host-side tests of the console helpers pass (`spike_util: 3 tests passed`), including `prt14_pin_is_address_reversed`.

Bluepad32 4.2.0 compiles with warnings in its own sources (unused console functions, since its console is turned off here, and a deprecated ESP-IDF timer driver); B compiles without warnings. SSP is turned off at run time (`esp_bluedroid_config_t.ssp_en = false`), not in Kconfig.

## Comparison

| Criterion | A. Bluepad32 / BTstack | B. Bluedroid HID host |
|---|---|---|
| Raw passthrough, input | Possible only through an internal struct field, not a public API. Reports sent during Bluepad32's own init are not forwarded. | Public API, every report. |
| Raw passthrough, output | Possible, but Bluepad32's Wii state machine also writes to the board (mode `0x34`, LEDs, memory reads). Its replies to the host's memory reads also go through Bluepad32's parser. Two drivers on one board. | Public API; the host is the only driver. |
| Wii pairing and PIN | Proven for Wii Remotes by Bluepad32 users; board support listed (PRT-13). Host-address PIN only. | Not proven with a board. The API supports binary 6-byte PINs and legacy pairing. Both PIN variants selectable. |
| Reconnection | Built in. | Built into Bluedroid (bonded devices); untested with a board. |
| License | Bluepad32 Apache-2.0, **but BTstack's license, clause 4, allows redistribution and use "solely for personal benefit and not for any commercial purpose or for monetary gain"**. Commercial use needs a license from BlueKitchen. | Apache-2.0 throughout (ESP-IDF). |
| Size | 639 KB app, 62 KB DRAM | 642 KB app, 37 KB DRAM |
| Maintenance | Active (5.0.0-beta1 on 2026-11-23), essentially one maintainer. Major versions change the parser API (5.0 changelog). | Espressif, part of ESP-IDF's support cycle. The Classic HID host is a smaller, less-used part of Bluedroid. |
| Board-specific code we own | Little, but tied to Bluepad32 internals. | None on the ESP32: the Wii protocol stays in `packages/protocol` and `packages/device`, as on every other path. |

### The licensing point

BTstack's `LICENSE` (read on 2026-12-18 from the BTstack repository) is a BSD-3-Clause text with a fourth clause that forbids commercial use. Bluepad32's own `LICENSE` repeats that BTstack "has a commercial license, but is free for open source projects". The text of clause 4 is what binds, and it is about **use**, not only sale. A physiotherapy practice that uses a Link at work is arguably commercial use. BalanceLab is MIT-licensed and aimed at practitioners, so a Link firmware containing BTstack would put a restriction on the very users we target, and on anyone selling assembled dongles (spec §18, HW-02). Raspberry Pi negotiated a commercial license for the Pico W only; it does not cover the ESP32.

## Decision

**Option B: ESP-IDF Bluedroid with the Classic HID host profile**, pinned to **ESP-IDF v5.4.5** in `tools/firmware/setup-idf.sh`.

Reasons, in order:
1. It gives raw reports in both directions through public APIs, with the host as the only driver of the board. That is the transparent bridge of spec §7.2 and architecture invariant 1. Option A needs a hook into Bluepad32 internals and shares the board with Bluepad32's own driver.
2. Its license has no restriction on commercial use. Option A would need the owner's approval and, for practices or dongle makers, a BlueKitchen license (`.claude/rules/clean-room.md`, dependencies).
3. Size is equal; Bluedroid uses less RAM.

Consequences:
- The firmware (#13) owns pairing: PIN reply with both variants selectable (PRT-14 is `verify`), bond storage in NVS, connectable scan mode for reconnection.
- The board protocol (extension ID, calibration, reporting mode, LED) stays in TypeScript. The Link does not read calibration or choose the reporting mode.
- Bluepad32 is **not** a dependency. Its prototype stays in `firmware/spikes/` only as the J+21 fallback (section 6), fetched outside the tree by `tools/firmware/fetch-bluepad32.sh` and built only with `build.sh --with-bluepad32`, so no BTstack code is in this repository or in the default build. Using it in a release needs a new ADR and the owner's decision (`needs-human`).
- Espressif supports each minor release for 30 months after its first stable release (`SUPPORT_POLICY.md` in ESP-IDF). The v5.4 tag is dated 2024-12-31, so v5.4 is supported until about mid-2027. Bluepad32 4.2.0 supports v5.3 and v5.4 only, which is why the spike pins v5.4.5. With option B nothing ties us to v5.4: #13 should move to v5.5 or v6.x, a one-line change in the installer plus a rebuild. **Update 2026-12-23 (#13):** the pin moved to v5.5.7, the latest v5.5 patch release; `firmware/spikes/build.sh --with-bluepad32` still uses v5.4.5.

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| Bluedroid's HID host refuses the board: missing or odd SDP HID record, or a failed `SET_PROTOCOL` at open (`ESP_HIDH_ERR_PROTO`). | Medium | J+21 check LNK-S2. Fallback 1: open the two L2CAP channels (PSM `0x11`, `0x13`) ourselves with Bluedroid's L2CAP API, still Apache-2.0. Fallback 2: prototype A for a non-commercial build, with the owner's decision. |
| Legacy PIN pairing fails, or only one PIN variant works. | Medium | Both variants selectable; J+21 LNK-3 / LNK-3b note which one works. |
| ESP32 controller and the board's Bluetooth chip disagree on role switch. A 2019 thread on the BTstack mailing list reports a Wii Remote that connects to an ESP32 but fails the role switch, while newer remotes work. This is controller-level, so it would hit both options. | Unknown | J+21 check LNK-S2 records the HCI status; if it happens, try refusing the role switch in the firmware. |
| Report rate through Bluedroid lower than the board's (PRT-15 intervals of 1–5, 18, 28 ms). | Low | J+21 MEA-6 and LNK-S3 measure it; compare with Bluetooth direct (WBT-5). |
| The cloud spike proves only that both stacks build. | Certain | Section 6. If the owner has an original ESP32 and a Wii Remote before J+21 (#31), LNK-S1…S4 can run early with the same console. |

## 6. Hardware checks (J+21)

Added to `docs/hardware/test-plan-j21.md`, section 4, as **LNK-S1…LNK-S4**, and linked from #30. They run with the spike firmware B and a serial monitor at 921600 baud, before or alongside the full firmware (#13):

- **LNK-S1** pairing with the SYNC button, both PIN rules;
- **LNK-S2** the HID host opens the board (SDP, protocol mode, role switch), raw reports both ways;
- **LNK-S3** report rate and intervals of the raw stream;
- **LNK-S4** board-initiated reconnection after a power cycle, without SYNC.

If LNK-S1 or LNK-S2 fails with B, the same steps run with prototype A and the result goes to a follow-up ADR.

## References

- ESP-IDF v5.4.5: `components/bt/host/bluedroid/api/include/api/esp_hidh_api.h` and `esp_gap_bt_api.h`; Bluetooth HID Host API reference, https://docs.espressif.com/projects/esp-idf/en/v5.4/esp32/api-reference/bluetooth/esp_hidh.html
- Bluepad32 4.2.0: https://github.com/ricardoquesada/bluepad32 (`LICENSE`, `docs/plat_esp32.md`, `docs/programmers_guide_raw.md`, `include/platform/uni_platform.h`); read only, nothing copied.
- BTstack `LICENSE`: https://github.com/bluekitchen/btstack/blob/master/LICENSE
- BTstack mailing list, "Role switch fails with ESP32 & Wiimote": https://groups.google.com/g/btstack-dev/c/eWqUROqFBV0
- Hackaday, "Raspberry Pi Pico W now supports Bluetooth" (BTstack commercial license for the Pico W): https://hackaday.com/2023/06/15/raspberry-pi-pico-w-now-supports-bluetooth
