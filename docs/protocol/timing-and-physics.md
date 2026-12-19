# Timing, accuracy, geometry and limits

Sources: see [sources.md](sources.md).

### PRT-15 — Sampling timing
- **Value:** Sampling is **irregular**. One study measured an average near 63 Hz that changes during a recording, alternating between a fast regime (> 100 Hz), a moderate one (≈ 54 Hz) and a slow one (≈ 35 Hz); inter-sample intervals cluster around 1–5 ms, 18 ms and 28 ms. Other papers report 100, 50, 40 or 30 Hz depending on the setup.
- **Sources:**
  1. S11, section 2.1 and Figure 1 (regimes and interval clusters, 20 s recording).
  2. S10, sections 1 and 2.3 (inconsistent sample rate and time jitter, citing Pagnacco et al. 2011; about 50 Hz with their laptop, so they averaged samples into fixed 93.75 ms windows).
- **Confidence:** confirmed (irregularity); probable — **single-source** (the exact interval clusters, S11 only)
- **Verification:** conformance test `prt15_interval_distribution` (the simulator's default transport model reproduces the three clusters, by seed); J+21 step "Timing" (interval histogram from Link and from Bluetooth direct, 60 s each). The golden traces then replace the literature model (spec §9).
- **Notes:** Never assume 100 Hz before resampling; never interpolate across gaps over 50 ms (CLAUDE.md). The rate may depend on the host stack, the reporting mode (PRT-09) and the continuous flag (PRT-23).

### PRT-16 — Accuracy
- **Value:** Total force uncertainty within **±9.1 N**, centre-of-pressure location within **±4.1 mm** (9 boards, calibrated masses, compared with a laboratory force plate). A second study found a COP RMS error of 2–6 mm before and 0.5–2 mm after an extra calibration against a force plate.
- **Sources:**
  1. S9, abstract and results.
  2. S10, abstract and results.
- **Confidence:** confirmed
- **Verification:** no simulator conformance beyond the sensor noise model (test `prt16_noise_model_within_accuracy`); J+21 step "Reference weights" compares with known masses. Reports cite PRT-16 when they state the board's limits (`.claude/rules/medical-and-trademark.md`).
- **Notes:** Both studies say the board suits low-resolution measurement and does not replace a laboratory force plate. BalanceLab wording: "research-grade sensor, indicative".

### PRT-17 — Sensor spacing and orientation
- **Value:**
  - Left-right spacing **L = 433 mm** (two sources agree).
  - Front-back spacing **W = 228 mm or 238 mm** (sources conflict).
  - Which physical edge the "top" sensors (TR, TL) are on is not stated by any source read.
- **Sources:**
  1. S9, methods: W = 228 mm and L = 433 mm, called "board dimensions", used in the COP equations.
  2. S10, Figure 3: X = 433 mm, Y = 238 mm, described as the dimensions needed for COP.
  3. S1 and S4 name the sensors top/bottom right/left without a physical reference.
- **Confidence:** verify (conflict)
- **Verification:** conformance test `prt17_cop_geometry_configurable` (COP uses L and W from the board profile; tests run with both W values. Default W = 228 mm until J+21, a T2 choice: it is the value of the earlier study, S9). J+21 steps:
  1. "Orientation": press each corner in turn, note which channel rises; record whether TR/TL are on the power-button edge. This fixes the +y direction of CLAUDE.md invariant 4.
  2. "Spacing": measure the centre-to-centre distance of the four feet with a ruler or calliper, left-right and front-back, three times each.
  3. "COP check": place a known mass at marked offsets (for example ±100 mm on each axis) and compare the computed COP with both W values.
- **Notes:** The difference is 10 mm on W, which changes y-COP by about 4 %. COP x and y formulas are in spec §6.4. Keep L and W in the board profile, never as constants in code.

### PRT-18 — Maximum rated load
- **Value:** About **150 kg** (the spec's value). Web search results point to a 150 kg (330 lb) rating outside Japan and a lower rating (about 136 kg, 300 lb) for the Japanese board, but no primary or secondary page could be read from this environment.
- **Sources:**
  1. Spec §8.3 (design-time value).
  2. None read: the manual and consumer pages were not reachable (see [sources.md](sources.md)).
- **Confidence:** research — **single-source** (spec only)
- **Verification:** no hardware test with heavy loads. J+21 step "Rated load": the owner reads the rating printed on the board's label or in its manual and photographs it. Simulator test `prt18_overload_flag` (the `overload` quality flag is raised above the configurable rated load).
- **Notes:** Keep the rated load in the board profile. The 140 kg simulator scenario (spec §9) stays below 150 kg.

### PRT-36 — Response timing
- **Value:** No source documents how long the board takes to answer a status request, a memory read or a write. The Linux driver waits up to **1 s** for each command before giving up (a host timeout, not a device fact).
- **Sources:**
  1. S4, `hid-wiimote.h` (command wait with a one-second timeout).
- **Confidence:** research — **single-source**
- **Verification:** the simulator's response latency is configurable (test `prt36_response_latency_configurable`, default a few milliseconds, by seed); J+21 step "Init transcript" records the latency of each request with timestamps.
- **Notes:** Proposal for the device driver: a 1 s timeout and three retries for calibration reads, until J+21 gives real numbers.

### PRT-37 — Power-off after inactivity
- **Value:** Unknown for the board. Wii Remotes disconnect on power-button hold (reason `0x15`) or on low battery (reason `0x14`); whether and when the board powers itself off while connected and idle is not documented.
- **Sources:**
  1. S2, "Power Button" (Wii Remote only).
- **Confidence:** research — **single-source**
- **Verification:** simulator option "idle power-off" off by default (test `prt37_idle_poweroff_configurable`); J+21 step "Idle": leave the board connected and unloaded for 15 minutes, note whether and when it disconnects.
