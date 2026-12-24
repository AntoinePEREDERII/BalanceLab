# Verify on hardware — input to the J+21 test plan

The hardware day is **2027-01-06** (J+21): Windows 11 and an Apple Silicon Mac, with the Link if an original ESP32 is available. This list feeds the protocol sections of the J+21 test plan, [`docs/hardware/test-plan-j21.md`](../hardware/test-plan-j21.md). The plan uses its own step IDs (`LNK-…`, `MEA-…`); aligning the plan with this list, including the checks it does not have yet (PRT-22, PRT-23, PRT-33 to PRT-38), is tracked in #49. Each step below names the facts it settles.

**Recording rule:** every step is recorded as a `.blrec` (raw reports in and out, with timestamps) so it can be replayed and turned into a golden trace (pseudonym `owner`).

| # | Step | What to do | What to record | Facts |
|---|---|---|---|---|
| 1 | Discovery | Press the SYNC button (note where it is on the board); scan from Windows and macOS. | Name, address, VID/PID seen by the OS / hidapi. | PRT-02, PRT-03 |
| 2 | Pairing | Pair with the host-address PIN (SYNC). Try the board-address PIN only if the first fails. | Which PIN worked on each OS; time to pair; errors. | PRT-14 |
| 3 | Identity / Status | Send `15 00`. | Full `0x20`: `LF` flags, `VV`. | PRT-01, PRT-24, PRT-26 |
| 4 | Init transcript | Run the PRT-32 sequence; one read in EEPROM, one at `0xB00000`, one 24-byte read while streaming. | Every report in and out with timestamps; request→answer latency; error codes; interleaving of data and `0x21`. | PRT-04, PRT-25, PRT-27, PRT-28, PRT-32, PRT-33, PRT-35, PRT-36 |
| 5 | Calibration | Read `0xA40020`–`0xA4003F` and `0xA40060`–`0xA40061`. | Raw bytes; CRC check result; monotonic 0/17/34 per sensor. | PRT-05, PRT-34, PRT-19 |
| 6 | Output reports | `11 10`, `11 00`; then `11 12` (ack request). | LED visible state; every `0x22` and its `EE`. | PRT-10, PRT-22, PRT-29 |
| 7 | Reporting mode | 60 s each in `0x32` and `0x34`, with `TT = 0x00` and `TT = 0x04`, board loaded. | Report rate; content of extension bytes 8–18. | PRT-09, PRT-23, PRT-30 |
| 8 | Timing | 60 s in `0x34` continuous, constant load, via the Link and via Bluetooth direct. | Inter-report interval histogram. | PRT-15 |
| 9 | Button | Short press while streaming; then a long press. | Buttons field; any disconnect and its reason. | PRT-11, PRT-31 |
| 10 | Orientation | Press TR, BR, TL, BL corners in turn (hand pressure, unloaded board). | Which channel rises; which edge has the power button. | PRT-07, PRT-17 |
| 11 | Spacing | Measure foot centre-to-centre distances, left-right and front-back, 3 times each. | mm values, photo of the measurement. | PRT-17 |
| 12 | COP check | Known mass at marked offsets (centre, ±100 mm on x and y). | Computed COP with W = 228 and W = 238. | PRT-17, PRT-16 |
| 13 | Reference weights | Known masses (spec §16.7), centre of the board. | Total kg vs reference. | PRT-06, PRT-16 |
| 14 | Battery | Fresh AA cells, then weak cells if available. | Extension byte 10, status `VV`, `LF` bit `0x01`. | PRT-08, PRT-20, PRT-26 |
| 15 | Temperature | Log byte 8 over 10 minutes; a cold board if practical. | Byte 8, `Tref`, total for the same mass. | PRT-08, PRT-19 |
| 16 | Idle | Leave connected and unloaded for 15 minutes. | Whether and when it disconnects; reason. | PRT-37 |
| 17 | Rated load | Read the label under the board or the manual. | Photo of the rating. | PRT-18 |
| 18 | Dead sensor (only if seen) | If a sensor stays constant: re-run init with the PRT-38 extra writes. | Before/after values. | PRT-38 |
| 19 | Link | If an original ESP32 is available: same as steps 3–8 through the Link. | `REPORT_IN` bodies start with the report ID. | PRT-13, PRT-21 |

## Facts that stay configurable until verified

Board profile (simulator and driver): `L`, `W` (PRT-17), rated load (PRT-18), reporting mode and continuous flag (PRT-09, PRT-23), temperature compensation on/off (PRT-19), battery thresholds (PRT-20), command timeout and retries (PRT-36), idle power-off (PRT-37), extra init writes (PRT-38), CRC check strict/warn (PRT-34).

Codec thresholds (`packages/protocol`, T2 choices from the ±9.1 N accuracy of PRT-16): `extremeNegativeKg` = 1 kg, below which a sensor's negative load flags the frame `clamped` (spec §11, PRT-06); `copMinKg` = 2 kg, below which the COP is `null` (spec §6.4). J+21 settles both from the empty-board noise and the reference-weight steps.

## Simulator assumptions to compare with the real board

The virtual board (`packages/simulator`, level 1) fills gaps the sources leave open. Each is a simulator choice, not a fact; the J+21 "Init transcript" step compares them with the real board:

- Before the PRT-32 init writes, extension register reads answer error 7, and data reports carry zero extension bytes (the encrypted stream of an uninitialised extension is not modelled).
- A write to an absent space (IR, speaker, unknown) is acknowledged with result `0x00`; an EEPROM write past `0x16FF` with result `0x08` (PRT-29 non-zero codes are research).
- Answers come one per `responseDelayMs` (default 2 ms, PRT-36 research), data reports every `sampleIntervalMs` (default 10 ms) with optional seeded jitter.
- Level 2 (#8) models, each off by default and set in the board profile:
  - `timing: PRT15_LITERATURE_TIMING`: three regimes (fast 1–5 ms with some 18 ms intervals, moderate 18 ms, slow 28 ms) that alternate with exponential dwell times of 2, 4 and 4 s. The clusters follow S11 (PRT-15, single-source); the widths, weights and dwell times are simulator choices. The J+21 "Timing" histograms replace them.
  - `loss`: data reports lost one by one or in bursts (Gilbert–Elliott). Acks and status reports are never lost: the real link may behave otherwise.
  - `dropouts`: windows without data reports while the board stays powered.
  - `offsetDriftRawPerMin`, `temperatureDriftRawPerMin` (PRT-19) and `batteryDrainRawPerMin` (PRT-20) change linearly with time since power-on. `lowBatteryRaw` turns on the PRT-26 status flag below a byte-10 value; the real threshold is unknown.
- Data reports pause while a read is answered (`suspendDataDuringRead`, PRT-33 verify).
