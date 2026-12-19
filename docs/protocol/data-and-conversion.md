# Board data and conversion to kilograms

Sources: see [sources.md](sources.md). "Extension byte n" means the n-th extension byte of a data report (PRT-30), counted from 0.

### PRT-07 — Sensor data
- **Value:** Extension bytes 0–7 hold four u16 **big-endian** raw sensor values in the order **TR, BR, TL, BL** (bytes 0–1 TR, 2–3 BR, 4–5 TL, 6–7 BL). The same 11 board bytes can also be read from registers `0xA40000`–`0xA4000A`.
- **Sources:**
  1. S1, "Data Format".
  2. S4: the board module decodes the first 8 extension bytes as four big-endian values in this order.
  3. S7 and S8 decode the same layout.
- **Confidence:** confirmed
- **Verification:** conformance test `prt07_sensor_layout`; J+21 step "Corners" (press each corner and check which value rises, see PRT-17).
- **Notes:** S3 says a Wii Remote streams extension bytes starting at register offset `0x08` for ordinary extensions, while S1 says the board data starts at `0xA40000`. The simulator must stream the board data from extension byte 0, as all decoders expect; reading `0xA40000` directly is only a diagnostic.

### PRT-08 — Temperature and battery bytes
- **Value:** Extension byte 8 = temperature (raw, unsigned), byte 9 = `0x00`, byte 10 = battery level (raw). They are only present in reports with at least 11 extension bytes (PRT-09).
- **Sources:**
  1. S1, "Data Format".
  2. S7 reads temperature from byte 8 and battery from byte 10 (its comments point to S1, so it is **not independent**); S6 states temperature support.
- **Confidence:** verify — **single-source**
- **Verification:** conformance test `prt08_temperature_battery_bytes`; J+21 steps "Battery" and "Temperature" (log bytes 8–10 over a 10-minute session; compare with status `VV`).
- **Notes:** S1 reports `0x1A` at about 20 °C and `0x0C` after an hour in a refrigerator. The unit is unknown.

### PRT-09 — Reporting mode for the board
- **Value:** `0x32` (8 extension bytes) carries the four sensors only. `0x34` (19 extension bytes) also carries temperature and battery. **Default: `0x34`.**
- **Sources:**
  1. S1, "Data Reporting" (0x32 for weight; 0x34 to include battery).
  2. S4: the kernel always selects `0x34` for the board when the extension is in use, and notes that some third-party boards only work in that mode.
- **Confidence:** probable
- **Verification:** conformance test `prt09_mode_0x32_and_0x34`; J+21 step "Reporting mode" (rate and content in each mode).
- **Notes:** Keep the mode configurable. The rate may differ between modes; J+21 measures it.

### PRT-06 — Weight conversion
- **Value:** Per sensor, piecewise-linear interpolation through the calibration points (PRT-05) at 0, 17 and 34 kg:
  - if `raw < c17`: `kg = 17 · (raw − c0) / (c17 − c0)`
  - else: `kg = 17 + 17 · (raw − c17) / (c34 − c17)`

  Above `c34` the upper segment is extended. The total is the sum of the four sensors.
- **Sources:**
  1. S1, "Calibration Data" (interpolate between the two surrounding points; above the highest point use the two highest).
  2. S4: the same two segments, extended above 34 kg, in units of 10 g (17 kg = 1700).
  3. S7: the same two segments, extended above 34 kg, in grams.
- **Confidence:** confirmed
- **Verification:** conformance test `prt06_piecewise_conversion` plus fast-check properties (monotonic in `raw`; exact at the three points; continuous at 17 kg); J+21 step "Reference weights" (known masses, spec §16.7).
- **Notes:** Implementations differ below 0 kg and above 34 kg:

  | Implementation | `raw < c0` | `raw > c34` |
  |---|---|---|
  | S4 Linux | 0 (clamped) | extended |
  | S7 Bluepad32 | 0 | extended |
  | S8 wiiuse | 0 | 34 kg per sensor (clamped) |
  | **BalanceLab** | **negative value kept, flagged when extreme** (CLAUDE.md) | **extended, `overload` flag above the rated load (PRT-18)** |

  Degenerate calibration (`c17 ≤ c0` or `c34 ≤ c17`) must not divide by zero: report a bad-calibration error.

### PRT-12 — Linux driver behaviour
- **Value:** The `hid-wiimote` driver:
  - identifies the board by extension ID `04 02` or by its name;
  - reads the calibration block itself (2 × 12 bytes) and exposes it in sysfs `bboard_calib` (since kernel 3.11) as 12 colon-separated 4-digit hex values: 0 kg ×4, 17 kg ×4, 34 kg ×4, order TR, BR, TL, BL;
  - reports calibrated per-sensor values on evdev axes `ABS_HAT0X`, `ABS_HAT0Y`, `ABS_HAT1X`, `ABS_HAT1Y` (TR, BR, TL, BL) in units of 10 g, and the button as `BTN_A`;
  - clamps values at or below the 0 kg point to 0 and does not clamp above 34 kg;
  - ignores the temperature byte; reports battery from the status report `VV` as `VV · 100 / 255` %;
  - selects mode `0x34` and exposes only LED 1.
- **Sources:**
  1. S4, `hid-wiimote-core.c` and the balance-board module of `hid-wiimote-modules.c` (read only).
  2. S5, `bboard_calib` entry (date May 2013, kernel 3.11).
- **Confidence:** confirmed
- **Verification:** no simulator test (third-party behaviour); used by the evdev fallback of spec §7.3. J+21 has no Linux machine planned; a later Linux check reads `bboard_calib` and compares it with our own read.
- **Notes:** Raw hidraw access is preferred on Linux so the same protocol stack runs everywhere (spec §7.3).

### PRT-19 — Temperature compensation
- **Value:** Reported formula used by Wii Fit (decompiled, not measured): `total_corrected = 0.9990813732 · total · (1 − 0.0007 · (T − Tref))`, where `T` is extension byte 8 (PRT-08) and `Tref` is register `0xA40060` (PRT-34). One raw step colder than the reference adds 0.07 % to the total.
- **Sources:**
  1. S1, "Data Format" (formula and constants) and "Calibration Data" (reference temperature location).
- **Confidence:** research — **single-source**
- **Verification:** conformance test `prt19_temperature_model` (the simulator's thermal drift model is configurable and off by default); J+21 step "Temperature" (log `T` and `Tref`; weigh the same mass cold and warm if possible).
- **Notes:** Off by default in BalanceLab. Enable only after J+21 data supports it. The 0.999 factor is a global gain and must not be confused with calibration.

### PRT-20 — Battery level mapping
- **Value:** For extension byte 10: `≥ 0x82` = 4 bars, `≥ 0x7D` = 3, `≥ 0x78` = 2, `≥ 0x6A` = 1, below = empty. The reference battery byte `0xA40021` (`0x69`) matches the empty threshold. A mapping to percent is unknown. The status report `VV` (PRT-26) is a different scale; the kernel maps it linearly as `VV · 100 / 255`.
- **Sources:**
  1. S1, "Data Format" and "Calibration Data".
  2. S7 uses the same thresholds but cites S1, so it is not independent.
- **Confidence:** research — **single-source**
- **Verification:** conformance test `prt20_battery_bars`; J+21 step "Battery" (new and weak AA cells; record byte 10, `VV` and the `LF` low-battery bit together).
- **Notes:** BalanceLab shows bars, not percent. Provisional default until J+21 fixes the threshold (spec §11): the `low-battery` quality flag is set on the "empty" bar or on status bit `0x01`.
