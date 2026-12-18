# Protocol dossier

This dossier is the **only** source of protocol facts for BalanceLab. The codec (`packages/protocol`), the simulator (`packages/simulator`) and the driver (`packages/device`) are built from it, and cite fact IDs in code (`// PRT-05`). Nothing here is copied from another project's code (`.claude/rules/clean-room.md`).

- [sources.md](sources.md) — source list (S1…S11), versions read, licenses, independence notes.
- [identity-and-link.md](identity-and-link.md) — identity, Bluetooth link, pairing.
- [reports.md](reports.md) — output and input report layouts.
- [memory-and-init.md](memory-and-init.md) — memory map, extension init, calibration block.
- [data-and-conversion.md](data-and-conversion.md) — sensor bytes, conversion to kg, Linux behaviour, temperature, battery.
- [timing-and-physics.md](timing-and-physics.md) — timing, accuracy, geometry, limits.
- [verify-on-hardware.md](verify-on-hardware.md) — the J+21 checks.

## Confidence levels

| Level | Meaning | What code does |
|---|---|---|
| `confirmed` | Two or more independent sources agree. | May hard-code, citing the ID. |
| `probable` | One strong source, or sources that agree but are not fully independent. | Implements it; a J+21 check confirms it. |
| `verify` | Sources conflict or concern the Wii Remote rather than the board; must be checked on the real board. | Keeps it **configurable**; J+21 check required. |
| `research` | Unknown or undocumented; any value is a working assumption. | Keeps it configurable with a safe default, off when optional. |

`single-source` is added when only one independent source exists. Such facts always get a J+21 check.

## Citation rules

1. Each entry has: ID, value, sources (with section), confidence, verification (conformance test name and J+21 step), notes. Format: `.claude/rules/clean-room.md`.
2. Sources are cited by their ID in [sources.md](sources.md), with the section or function area read. Code sources are paraphrased, never quoted or copied.
3. New facts take the next free ID. IDs are never reused or renumbered.
4. Every fact names at least one simulator conformance test, `prtNN_<what>`, in `packages/simulator`.
5. A change of value or confidence is made in the same PR as the code that depends on it, and noted in the entry.

## Index

| ID | Fact | Value (short) | Confidence | Conformance test | File |
|---|---|---|---|---|---|
| PRT-01 | Board identity | Wii Remote + permanent Balance Board extension | confirmed | `prt01_board_is_wiimote_with_extension` | [identity](identity-and-link.md#prt-01--board-identity) |
| PRT-02 | Bluetooth / HID name | `Nintendo RVL-WBC-01` | confirmed | `prt02_board_name` | [identity](identity-and-link.md#prt-02--bluetooth--hid-name) |
| PRT-03 | HID IDs | VID `0x057E`, PID `0x0306` | probable | `prt03_hid_ids` | [identity](identity-and-link.md#prt-03--hid-vendor-and-product-ids) |
| PRT-04 | Extension ID | `00 00 A4 20 04 02` at `0xA400FA` | confirmed | `prt04_extension_id` | [memory](memory-and-init.md#prt-04--extension-id) |
| PRT-05 | Calibration block | 24 B at `0xA40024`, 0/17/34 kg, u16 BE, TR BR TL BL | confirmed | `prt05_calibration_layout` | [memory](memory-and-init.md#prt-05--calibration-block) |
| PRT-06 | Weight conversion | piecewise linear 0/17/34 kg, extended above 34 | confirmed | `prt06_piecewise_conversion` | [data](data-and-conversion.md#prt-06--weight-conversion) |
| PRT-07 | Sensor data | ext bytes 0–7, u16 BE, TR BR TL BL | confirmed | `prt07_sensor_layout` | [data](data-and-conversion.md#prt-07--sensor-data) |
| PRT-08 | Temperature, battery bytes | ext byte 8 and 10 | verify, single-source | `prt08_temperature_battery_bytes` | [data](data-and-conversion.md#prt-08--temperature-and-battery-bytes) |
| PRT-09 | Reporting mode for the board | `0x34` default, `0x32` sensors only | probable | `prt09_mode_0x32_and_0x34` | [data](data-and-conversion.md#prt-09--reporting-mode-for-the-board) |
| PRT-10 | Power LED | `11 LL`, bit `0x10` | confirmed | `prt10_led_bit` | [reports](reports.md#prt-10--power-led-report-0x11) |
| PRT-11 | Front button | button A, mask `0x0008` | confirmed | `prt11_button_a_bit` | [reports](reports.md#prt-11--front-button) |
| PRT-12 | Linux driver behaviour | own calibration, `bboard_calib`, clamps < 0 kg, 10 g units | confirmed | — (third party) | [data](data-and-conversion.md#prt-12--linux-driver-behaviour) |
| PRT-13 | Bluepad32 | 4 sensors + temperature; original ESP32 (also Pico W) | confirmed | — (not a board fact) | [identity](identity-and-link.md#prt-13--bluepad32-support) |
| PRT-14 | Pairing PIN | reversed host address (SYNC) / reversed board address | verify, single-source | — (below transport) | [identity](identity-and-link.md#prt-14--pairing-pin) |
| PRT-15 | Timing | irregular; clusters 1–5, 18, 28 ms | confirmed / clusters probable | `prt15_interval_distribution` | [timing](timing-and-physics.md#prt-15--sampling-timing) |
| PRT-16 | Accuracy | ±9.1 N, COP ±4.1 mm | confirmed | `prt16_noise_model_within_accuracy` | [timing](timing-and-physics.md#prt-16--accuracy) |
| PRT-17 | Sensor spacing, orientation | L 433 mm; W 228 **or** 238 mm; "top" edge unknown | verify | `prt17_cop_geometry_configurable` | [timing](timing-and-physics.md#prt-17--sensor-spacing-and-orientation) |
| PRT-18 | Maximum rated load | ~150 kg | research, single-source | `prt18_overload_flag` | [timing](timing-and-physics.md#prt-18--maximum-rated-load) |
| PRT-19 | Temperature compensation | Wii Fit formula, `Tref` at `0xA40060` | research, single-source | `prt19_temperature_model` | [data](data-and-conversion.md#prt-19--temperature-compensation) |
| PRT-20 | Battery mapping | bars at `0x82/0x7D/0x78/0x6A` | research, single-source | `prt20_battery_bars` | [data](data-and-conversion.md#prt-20--battery-level-mapping) |
| PRT-21 | HID transport framing | PSM `0x11`/`0x13`; `0xA1`/`0xA2` header not in `RawReport` | confirmed | `prt21_rawreport_has_no_transaction_header` | [identity](identity-and-link.md#prt-21--hid-transport-framing) |
| PRT-22 | Output report first byte | rumble `0x01`, ack `0x02`, registers/enable `0x04`; no rumble motor | confirmed / ack probable | `prt22_rumble_bit_ignored`, `prt22_ack_request_bit` | [reports](reports.md#prt-22--common-first-payload-byte-of-output-reports) |
| PRT-23 | Reporting mode `0x12` | `12 TT MM`, continuous `0x04` | confirmed / rate verify | `prt23_reporting_mode` | [reports](reports.md#prt-23--data-reporting-mode-report-0x12) |
| PRT-24 | Status request `0x15` | `15 00` → `0x20` | confirmed | `prt24_status_request_answers_0x20` | [reports](reports.md#prt-24--status-request-report-0x15) |
| PRT-25 | Write `0x16` | `16 MM AAAAAA SS D×16` → `0x22` | confirmed | `prt25_write_register` | [reports](reports.md#prt-25--write-memory-or-registers-report-0x16) |
| PRT-26 | Status `0x20` | `20 BB BB LF 00 00 VV` | confirmed / values verify | `prt26_status_layout` | [reports](reports.md#prt-26--status-report-0x20) |
| PRT-27 | Read `0x17` | `17 MM AAAAAA SSSS` | confirmed | `prt27_read_register_request` | [reports](reports.md#prt-27--read-memory-or-registers-report-0x17) |
| PRT-28 | Read data `0x21` | `21 BB BB SE AAAA D×16`; errors 0/7/8 | confirmed | `prt28_read_data_layout`, `prt28_error_codes` | [reports](reports.md#prt-28--read-data-0x21-and-its-error-codes) |
| PRT-29 | Acknowledge `0x22` | `22 BB BB RR EE`, `00` = OK | confirmed / codes research | `prt29_ack_layout` | [reports](reports.md#prt-29--acknowledge--function-result-0x22) |
| PRT-30 | Data reports `0x32`, `0x34` | buttons + 8 / 19 ext bytes | confirmed | `prt30_data_report_layouts` | [reports](reports.md#prt-30--data-reports-0x32-and-0x34) |
| PRT-31 | Core buttons field | 2 bytes, BE mask | confirmed | `prt31_buttons_field_position` | [reports](reports.md#prt-31--core-buttons-field) |
| PRT-32 | Extension init | `0x55`→`F0`, `0x00`→`FB`, read ID | confirmed | `prt32_extension_init_sequence` | [memory](memory-and-init.md#prt-32--extension-initialisation-sequence-host-side) |
| PRT-33 | 16-byte read chunks | ⌈N/16⌉ `0x21` reports | confirmed / suspension verify | `prt33_read_chunking` | [memory](memory-and-init.md#prt-33--memory-reads-in-16-byte-chunks) |
| PRT-34 | Calibration header, CRC, `Tref` | CRC-32 of 28 bytes at `0xA4003C` | probable, single-source | `prt34_calibration_checksum` | [memory](memory-and-init.md#prt-34--calibration-header-checksum-and-reference-temperature) |
| PRT-35 | Address spaces | EEPROM `0x1700` B; ext regs `0xA400xx`; no IR/speaker | probable, single-source | `prt35_address_spaces` | [memory](memory-and-init.md#prt-35--address-spaces-on-the-board) |
| PRT-36 | Response timing | undocumented; host timeout 1 s (Linux) | research, single-source | `prt36_response_latency_configurable` | [timing](timing-and-physics.md#prt-36--response-timing) |
| PRT-37 | Idle power-off | unknown | research, single-source | `prt37_idle_poweroff_configurable` | [timing](timing-and-physics.md#prt-37--power-off-after-inactivity) |
| PRT-38 | Wii init, `0xA400F1` writes | console writes `0xAA` to `F1`; purpose unknown | research, single-source | `prt38_f1_writes_accepted` | [memory](memory-and-init.md#prt-38--wii-console-init-sequence-and-the-0xa400f1-writes) |

## Changes from the spec table (§8.3)

- **PRT-02** probable → confirmed (WiiBrew and the Linux driver agree).
- **PRT-04** probable → confirmed (four sources).
- **PRT-07** probable → confirmed (WiiBrew, Linux, Bluepad32, wiiuse).
- **PRT-08** stays `verify`, now marked single-source (Bluepad32 follows WiiBrew).
- **PRT-09** verify → probable; default mode `0x34` (Linux always uses it for the board).
- **PRT-10, PRT-11** probable → confirmed.
- **PRT-13** adds Raspberry Pi Pico W / Pico 2 W support (not a BalanceLab target).
- **PRT-15** splits: irregularity confirmed (two studies), interval clusters single-source.
- **PRT-17** gains the orientation question and three J+21 steps.
- **PRT-18** verify → research: no readable source in this environment.
- **PRT-19** research, but now with a documented candidate formula and the `Tref` register (single-source).
- **PRT-20** research, with documented bar thresholds (single-source).
- PRT-21 to PRT-38 are new.

## Clean-room checklist (done for v1)

- [x] No code, comments, identifiers or tables copied from S4, S7 or S8; behaviour is paraphrased.
- [x] No quotes from third-party code; wiki content is paraphrased, numbers are facts.
- [x] Sample calibration dumps from WiiBrew are cited, not copied into fixtures.
- [x] Every fact has an ID, value, sources or `single-source`, confidence and a verification plan.
- [x] Every `verify` and `research` fact has a J+21 step in [verify-on-hardware.md](verify-on-hardware.md), except PRT-12 and PRT-13, which are about third-party software.
