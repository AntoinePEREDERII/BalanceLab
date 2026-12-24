# BalanceLab — Relaunch Design Spec

| | |
|---|---|
| **Date** | 2026-12-16 |
| **Status** | Approved by the owner on 2026-12-18. The design was approved section by section during brainstorming (7/7). |
| **Owner** | Antoine Perederii (GitHub: `AntoinePEREDERII`) |
| **Formerly** | WiiHealth (2025 prototype, archived on branch `archive/prototype-2025`) |
| **Real-hardware test day ("J+21")** | 2027-01-06 |
| **Repo language** | English (code, issues, PRs, technical docs). App UI, user guide and README: French + English. |

---

## 1. Summary

BalanceLab is an open-source **desktop app (Windows, macOS, Linux) plus a web demo** that turns a Nintendo Wii Balance Board (WBB) into a **low-cost balance and weight assessment tool for physiotherapists and clinicians**. It offers four modules: **Measure**, **Health/Physio**, **Games** and **Controller** (the board as an input device for other games), plus an experimental **Lab** area.

Development is carried out by **autonomous Claude Code threads** inside a Claude Code Project. They work against a **byte-accurate board simulator**, because the owner can only test with the real board on **2027-01-06**. On that day the app must connect and measure on the owner's Windows PC and Apple Silicon Mac (M2 Pro).

Releases ship as downloadable installers on GitHub Releases: `.exe` for Windows, a universal `.dmg` for macOS (native on Apple Silicon and on Intel), and `.AppImage`/`.deb` for Linux.

---

## 2. Context — audit of the 2025 prototype

The repository holds 4 commits from 2025-02-11, one Java file (45 lines), a Maven `pom.xml`, an MIT `LICENSE` and a one-line README. It is private.

| # | Finding | Impact |
|---|---|---|
| 1 | `Main.java` declares `public class WiiBalanceBoardExample` (javac rejects it) and has no `package` line although it sits in `org/wiiHealth/`. | Does not compile. |
| 2 | The API it calls (`WiiUseApiManager.getInstance()`, `activateBalanceBoard()`, `onBalanceBoardData()`, `getWeightKg()`, `getCopX()`) does not appear in WiiuseJ documentation. The anonymous listener implements one method of an interface that has about a dozen. | Most likely generated code that never ran. |
| 3 | WiiuseJ is an unmaintained JNI wrapper over the C library wiiuse, with native binaries and no Balance Board support in its original release. The JitPack artifact cannot be verified, and `jitpack.io` is not reachable from Claude cloud sessions. | Dead dependency. |
| 4 | wiiuse is GPLv3 (with a non-standard "LGPL for non-commercial use" variant). | Incompatible with shipping a clean MIT product. |
| 5 | Java 1.8 target (end of life); groupId `fr.perederii` vs package `org.wiiHealth`; mixed C/Java `.gitignore`. | Hygiene. |
| 6 | No tests, no CI, no hardware abstraction. | Impossible to work without the board. |

**Positives kept:** the intent (weight + centre of gravity), the MIT license, a clean history with no secrets.

**Decision:** restart from scratch. The current `main` is preserved as branch `archive/prototype-2025` and tag `prototype-2025`, then the repository is rebuilt as BalanceLab.

---

## 3. Goals, non-goals, success criteria

### Goals
- **G1** Reliable connection to the board on Windows 11, macOS (Apple Silicon first) and Linux.
- **G2** Accurate live weight and centre of pressure (COP), with honest quality indicators.
- **G3** Standardised balance tests and reports useful to physiotherapists.
- **G4** Rehabilitation games, and the board usable as a controller.
- **G5** A fully autonomous open-source workflow: spec → issues → threads → PRs → releases.
- **G6** Easy installation for non-technical users.

### Non-goals (for now)
- Cloud sync, online accounts, telemetry.
- Native mobile apps. The web version may serve tablets later; a mobile app is a P3 idea (see §18).
- Any diagnosis, fall-risk score or medical claim.
- Nintendo assets (logos, sounds, images, fonts) of any kind.
- Supporting other Wii accessories.

### Success criteria for the hardware test (milestone M1 → M2)
- **S1** On Windows 11 and on macOS (M2 Pro), the app connects to the real board through the BalanceLab Link (ESP32 dongle). It shows live weight within ±1.0 kg of a reference bathroom scale for a 60–90 kg person. The board's published force accuracy is about ±9 N.
- **S2** Windows Bluetooth direct either works, or its failure is documented with logs and a known workaround.
- **S3** The macOS Bluetooth direct spike has a documented outcome: works, partial, or not feasible.
- **S4** Real sessions are recorded (`.blrec`), replay through the simulator, and are committed as golden traces.
- **S5** v0.1.0 installers are downloadable from a GitHub Release for every supported platform.
- **S6** CI is green, and line coverage is ≥ 90 % on the core TypeScript packages.

---

## 4. Naming and trademark rules

- The product name is **BalanceLab**. The repository `AntoinePEREDERII/WiiHealth` was renamed `BalanceLab` by the owner (done by 2026-12-18); GitHub redirects old URLs.
- "Wii" and "Wii Balance Board" are Nintendo trademarks (e.g. USPTO "WII BALANCE BOARD"). They may only appear descriptively: *"compatible with the Wii Balance Board"*.
- Every public surface (README, app About screen, release notes, website) carries: *"BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo."*
- No Nintendo artwork, sounds, fonts, product photos or UI imitation.
- Before v1.0, run a trademark clearance check of "BalanceLab" (INPI / EUIPO). This is a backlog item.

---

## 5. Product scope — feature catalogue

**App menu:** Home → Measure · Health/Physio · Games · Controller · Lab (experimental, hidden by default) · Settings.

**Difficulty:** F = easy · M = medium · D = hard.

**Priorities:**
- **P0:** required for the hardware test (milestone M1).
- **P1:** v0.2 (Health/Physio) and v0.3 (Games and Controller).
- **P2:** next.
- **P3:** lab or long term.

### P0 — MVP for the hardware test (M0–M1)

| ID | Feature | Diff. |
|---|---|---|
| CON-01 | BalanceLab Link firmware v0 (ESP32 transparent Bluetooth ↔ USB bridge) and its serial transport (desktop + Web Serial) | M |
| CON-02 | Bluetooth direct on Windows (pairing assistant + HID transport) | D |
| CON-03 | Bluetooth direct spike on macOS; outcome documented | D |
| BRD-01 | Board session: init, calibration read and cache, battery, temperature, front button events, LED feedback | F |
| BRD-02 | Automatic reconnection with backoff | M |
| MES-01 | Live view: 4 sensors, total weight, COP dot on a board diagram | F |
| MES-02 | Stable weighing (auto-lock when the person is still), tare/zero | F |
| REC-01 | Raw recorder and replayer (`.blrec`) | F |
| SIM-01 | Simulator levels 1 and 2, plus the protocol dossier | M |
| DST-01 | Unsigned installers for all platforms via CI, plus the web demo on GitHub Pages | M |
| DOC-01 | Step-by-step hardware test plan for J+21 | F |

The three connection items (CON-01/02/03) are the riskiest and start in week 1.

### P1 — v0.2 "Health/Physio" and v0.3 "Games and Controller"

| ID | Feature | Diff. |
|---|---|---|
| HLT-01 | Patient profiles (pseudonyms) and history | M |
| HLT-02 | Romberg test (eyes open / eyes closed): path length, mean velocity, 95 % ellipse area, RMS, range, Romberg quotient | M |
| HLT-03 | Weight distribution left/right and front/back (live + test), asymmetry index | F |
| HLT-04 | PDF session report and progress charts | M |
| MES-03 | Weight tracking: chart, BMI (if height given), kg/lb, CSV/JSON export | M |
| GAM-01 | "Targets" game: reach targets by shifting weight (also a rehab exercise) | M |
| CTL-01 | Controller mode v1: COP → arrow keys / WASD / mouse, sensitivity and dead zone | M |
| CON-04 | Bluetooth direct on Linux | M |
| HW-01 | 3D-printable case for an ESP32 DevKit | F |

### P2 — Next

| ID | Feature | Diff. |
|---|---|---|
| HLT-05 | Four-condition balance test (firm/foam × eyes open/closed, mCTSIB-style) | F |
| HLT-06 | Limits of stability (8 directions) | M |
| HLT-07 | Single-leg stance (hold time + sway) | F |
| HLT-08 | Five-times sit-to-stand (duration) | M |
| HLT-09 | Jump height from flight time | M |
| HLT-10 | Exercise programmes prescribed by the physiotherapist | M |
| GAM-02 | Games: ski/slalom, "statue" (stillness), ball maze | M |
| CTL-02 | Local WebSocket API for external games, plus a Godot example | F |
| DST-02 | Automatic updates (Tauri updater) | M |
| DAT-01 | Encrypted database and backups | M |
| HW-02 | "BalanceLab Link" PCB (KiCad) | D |

### P3 — Lab and long term

| ID | Feature | Diff. |
|---|---|---|
| LAB-01 | Heart rate from ballistocardiography while standing still (experimental) | D |
| LAB-02 | Respiratory rate from COP oscillations (experimental) | D |
| HW-03 | Hardware mod: read the 4 load cells directly with a precise multi-channel ADC (stable 100–1000 Hz) | D |
| LAB-03 | Two synchronised boards (one per foot) / two players | D |
| CTL-03 | Virtual Xbox controller on Windows | M |
| CON-05 | Link in BLE or Wi-Fi mode, so tablets and a future mobile app can connect | M |
| HLT-11 | Age norms and fall-risk indicators. Regulatory boundary: only with scientific validation and explicit approval. | D |

### Explicitly excluded
- Cloud and online accounts.
- Native mobile apps for now (see CON-05 / §18).
- Any automatic diagnosis.

---

## 6. Architecture

### 6.1 Layers and data flow

```
Balance Board
   │ Bluetooth Classic (HID over L2CAP)
   ▼
1. CONNECTION (one of)   Link dongle (USB serial) · Bluetooth direct (OS) · Simulator · Replay
   │ raw HID reports (bytes) + timestamps
   ▼
2. DRIVER                 Wiimote/WBB protocol: init, calibration, reporting mode, status
   │ Frames (~100/s): raw + kg per sensor, total, COP, button, battery, temperature, flags
   ▼
3. SIGNAL                 gap detection, resampling, filtering, weighing stability
   │
   ▼
4. FEATURES               Measure · Health/Physio · Games · Controller · Lab · Export
   │
   ▼
5. UI + LOCAL STORAGE     React UI · SQLite (desktop) / IndexedDB (web)
```

**Key rule:** every connection path, the simulator included, exchanges the **same raw board reports**. Layers 2–5 are identical whatever the path, and run without hardware.

### 6.2 Monorepo layout

pnpm workspaces for TypeScript, a Cargo workspace for Rust.

```
BalanceLab/
├─ apps/
│  ├─ desktop/            # Tauri 2 shell (src-tauri/) embedding packages/ui
│  └─ web/                # same UI as a static site (demo, Web Serial/WebHID, E2E target)
├─ packages/
│  ├─ protocol/           # pure codec: output/input reports, memory map, calibration parsing
│  ├─ device/             # BoardSession state machine over a Transport → Frames
│  ├─ transport/          # Transport contract + sim / replay / web-serial / webhid / tauri adapters
│  ├─ link-protocol/      # Link dongle serial framing (shared test vectors with firmware)
│  ├─ simulator/          # virtual board + virtual Link + body model + scenarios + faults
│  ├─ signal/             # resampling, filters, COP, weighing stability
│  ├─ clinical/           # test protocols (versioned), metrics, quality flags
│  ├─ storage/            # data model + repositories (SQLite / IndexedDB), exports
│  ├─ games/              # mini-games (Canvas/PixiJS) + COP input abstraction
│  └─ ui/                 # React app: screens, design system, charts, i18n (fr/en)
├─ crates/                # Rust: serial, hid, bt (windows/macos/linux), input, api
├─ firmware/esp32-link/   # ESP32 firmware (ESP-IDF) + host-side tests + web flasher page
├─ hardware/              # case (parametric CAD), later PCB (KiCad)
├─ tools/                 # blrec inspector, trace tools, GitHub setup scripts
└─ docs/                  # spec, ADRs, protocol dossier, clinical methods, setup, test plans
```

**Default technical choices** (to confirm in ADR-001 by the Foundations thread): TypeScript strict, React + Vite, Tailwind CSS + shadcn/ui (Radix), Zustand, uPlot for real-time charts, i18next, Vitest + fast-check, Playwright, ESLint + Prettier, Rust stable with `clippy`/`rustfmt`, Tauri 2, `pdf-lib` for reports.

### 6.3 Transport contract (TypeScript)

```ts
export type TransportKind =
  | 'sim' | 'replay' | 'link-serial' | 'link-webserial' | 'bt-hid' | 'webhid';

export interface RawReport {
  /** HID report ID followed by its payload, exactly as exchanged with the board
   *  (without the 0xA1/0xA2 L2CAP transaction header). */
  bytes: Uint8Array;
  /** Monotonic timestamp in microseconds, taken as close to the radio as possible. */
  tUs: number;
  /** Where the timestamp was taken: Link clock > native layer > JS. */
  clock: 'link' | 'native' | 'js';
}

export type TransportState =
  | 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

export interface Transport {
  readonly kind: TransportKind;
  readonly info: TransportInfo;            // adapter, OS, firmware version, board address…
  open(signal?: AbortSignal): Promise<void>;
  close(): Promise<void>;
  send(bytes: Uint8Array): Promise<void>;  // output report: [reportId, ...payload]
  onReport(listener: (r: RawReport) => void): () => void;
  onState(listener: (s: TransportState) => void): () => void;
}
```

### 6.4 Frame model

```ts
type Quad<T> = [tr: T, br: T, tl: T, bl: T];   // top-right, bottom-right, top-left, bottom-left

export interface Frame {
  seq: number;
  tUs: number;
  raw: Quad<number>;                 // 16-bit sensor values
  kg: Quad<number>;                  // calibrated per sensor
  totalKg: number;
  cop: { xMm: number; yMm: number } | null;   // null when totalKg < copMinKg
  button: boolean;
  temperatureRaw?: number;
  batteryRaw?: number;
  flags: { gapBefore?: boolean; lowBattery?: boolean; overload?: boolean; clamped?: boolean };
}
```

**Coordinates:** the origin is the board centre. +x points to the user's right, +y points to the board front (the power-button side). The physical orientation is confirmed on J+21 (fact PRT-17).

**Formulas** (L = left-right sensor spacing, W = front-back spacing; see PRT-17):

```
x = (L/2) · ((TR + BR) − (TL + BL)) / total
y = (W/2) · ((TR + TL) − (BR + BL)) / total
```

### 6.5 Native layer (Rust) — the only OS-specific code

| Crate | Responsibility |
|---|---|
| `bl-native-serial` | List and open serial ports (known USB-UART VID/PIDs: CP210x, CH340/CH9102, FTDI), Link framing, stream RawReports to the UI through Tauri `Channel`s. Timestamps come from the Link clock. |
| `bl-native-hid` | `hidapi`: open the board's HID device (VID 0x057E, PID 0x0306), read/write reports, timestamp at read. |
| `bl-native-bt` | `windows` module: scan + pairing + enabling the HID service via the Win32 Bluetooth APIs. `macos` module: IOBluetooth L2CAP channels (PSM 0x11/0x13) via `objc2` bindings. `linux` module: BlueZ pairing helper + hidraw. |
| `bl-native-input` | Synthetic keyboard/mouse for the Controller mode (`enigo`). macOS needs the Accessibility permission. |
| `bl-native-api` | Local WebSocket server on `127.0.0.1` for external games (P2). |

The Tauri app crate exposes these commands: `transport_list`, `transport_open`, `transport_send`, `transport_close`, `bt_scan`, `bt_pair`, `bt_pair_cancel`, `input_start`, `input_stop`.

Tauri plugins: SQL (SQLite), dialog/fs (exports), log, and updater (P2).

### 6.6 Two builds of one UI
- **Desktop** (`apps/desktop`): every transport, SQLite, native pairing, controller mode, installers.
- **Web** (`apps/web`): simulator, replay, Link over Web Serial (Chrome/Edge), WebHID (experimental), IndexedDB. It is deployed to GitHub Pages as a live demo with a simulated board, and it is the target of the automated E2E tests run by the threads.

### 6.7 Storage and data model
- Entities:
  - **Profile**: id, pseudonym, optional birth year, sex, height, notes.
  - **Session**: profile, start/end time, transport, Link firmware, board address, calibration snapshot, app version.
  - **Recording**: `.blrec` file reference.
  - **TestResult**: protocol id + version, metrics, quality flags.
  - **WeightEntry**.
- A repository interface sits in `packages/storage`, with two adapters: SQLite with migrations (desktop) and IndexedDB (web).
- Exports: CSV (frames), JSON (session + results), PDF (report).

### 6.8 Recording format `.blrec` (v1)
JSON Lines, optionally gzip-compressed.
- **Line 1, the header:** `{format:"blrec", version:1, app, transport, device:{name, address?, linkFirmware?}, calibration, startedAt}`.
- **Each next line:** `{t:<µs>, dir:"in"|"out", hex:"<report bytes>"}`.

Recordings store **raw reports**, not processed frames, so a replay exercises the whole stack. This is simulator level 3.

---

## 7. Connectivity strategy

### 7.1 Priorities
1. **BalanceLab Link (ESP32 dongle).** The primary, plug-and-play path, identical on all OSes. It removes dependence on Windows/macOS Bluetooth stacks.
2. **Bluetooth direct.** A bonus that needs no extra hardware. Order: Windows → Linux → macOS (spike).
3. **Simulator / replay.** Always available.
4. The Raspberry Pi bridge is **dropped** from v1; the Link covers the need.

### 7.2 BalanceLab Link (ESP32)

**Compatible chips:** only the **original ESP32** (modules ESP-WROOM-32, ESP32-WROVER, chip ESP32-D0WD), because the board uses Bluetooth Classic (BR/EDR).
- ESP32-S2 has no Bluetooth.
- ESP32-S3/C3/C6/H2 support BLE only.
- ESP8266 has no Bluetooth.

**Firmware stack — week-1 spike, decided in an ADR:**

| Option | Pros | Cons |
|---|---|---|
| A. Bluepad32 | Documented WBB support (4 sensors + temperature), maintained, Apache-2.0 | Built on BTstack, which is free for non-commercial use only (commercial dongles would need a license). Raw passthrough mode to verify. |
| B. ESP-IDF Bluedroid Classic HID host | Apache-2.0, no extra licensing | Wii pairing quirks (PIN) to handle ourselves. Less proven with the WBB. |

**Serial protocol v1** (`packages/link-protocol` + firmware):
- USB-UART at 921600 baud, 8N1.
- Frames are COBS-encoded, separated by `0x00`.
- Payload: `[type u8][len u16 LE][body][crc16-ccitt LE]`.

| Type | Direction | Body |
|---|---|---|
| `0x01 HELLO` | host → link | protocol version |
| `0x81 HELLO_ACK` | link → host | protocol version, firmware version, link BT address, capabilities |
| `0x02 SCAN_START` / `0x03 CONNECT` / `0x04 DISCONNECT` | host → link | target address, pairing mode |
| `0x05 REPORT_OUT` | host → link | raw output report |
| `0x85 REPORT_IN` | link → host | `u64 tUs` + raw input report |
| `0x86 LINK_STATE` | link → host | Bluetooth state changes |
| `0x87 LOG` / `0x88 ERROR` | link → host | diagnostics |
| `0x89 BOARD_SAMPLE` | link → host | **Fallback only**: processed values, if transparent passthrough proves infeasible with the chosen stack. It is documented as degraded fidelity. |

- Shared **test vectors** (`firmware/esp32-link/protocol/vectors.json`) are consumed by both the C firmware tests and the TypeScript codec tests.
- **Versioning:** the app checks `HELLO_ACK`. If the firmware is out of date, it sends the user to the web flasher.
- **Flashing:** a GitHub Pages page using ESP Web Tools (Web Serial; one click from Chrome/Edge). Firmware `.bin` files are attached to Releases.
- **Before J+21:** the firmware is built and unit-tested in CI. If the owner has an ESP32 (and ideally a regular Wii Remote), the USB handshake and pairing can be validated earlier (see §21).

### 7.3 Bluetooth direct

- **Windows 11:**
  - An in-app pairing assistant scans for `Nintendo RVL-WBC-01`. It authenticates with PIN = host radio address reversed ("SYNC" button pairing) via `BluetoothAuthenticateDeviceEx`, enables the HID service (`BluetoothSetServiceState`), waits for the HID device, then opens it with `hidapi`.
  - Known risks: flaky pairing on Windows 11 and some adapters, and output reports needing `WriteFile` vs `HidD_SetOutputReport` depending on the stack.
  - References: Microsoft docs, WiimoteLib (MS-PL), Dolphin and WiimotePair (GPL, read only).
- **Linux:**
  - BlueZ handles Wii pairing; the kernel `hid-wiimote` driver supports the board.
  - Preferred path: hidraw raw reports through `hidapi`, so the same protocol stack is used everywhere, if coexistence with the kernel driver works.
  - Fallback: the kernel's evdev interface (calibrated values) through a dedicated adapter.
- **macOS:**
  - IOBluetooth inquiry, then L2CAP channels PSM 0x11 (control) and 0x13 (interrupt), via `objc2`. Requires `NSBluetoothAlwaysUsageDescription`.
  - Public Wiimote tools report breakage since macOS 12, and no evidence was found of a WBB working on recent macOS. The spike documents the outcome. If it fails, Mac users use the Link.

### 7.4 Web
- Web Serial carries the Link in Chrome/Edge, with the same framing codec.
- WebHID is experimental, for boards already paired at OS level.
- Firefox and Safari get the simulator demo only.

---

## 8. Protocol dossier and clean-room policy

### 8.1 Rules
1. Every protocol fact lives in `docs/protocol/` with an ID (`PRT-xx`), its value, **at least two independent sources**, and a confidence level: `confirmed`, `probable`, or `verify-on-hardware`.
2. **Read others' code to understand it; never copy it.** Much of it is GPL. We write our own implementation and cite sources in comments (`// PRT-05`).
3. Facts that are not copyrightable (addresses, byte layouts, constants, formulas) may be used freely once documented.
4. Every fact has at least one simulator conformance test.

### 8.2 Reference sources

| Source | Content | License | Use |
|---|---|---|---|
| WiiBrew wiki (Wiimote, Wii Balance Board pages) | Reverse-engineered protocol docs | Wiki content license (verify) | Facts, citations |
| Linux `drivers/hid/hid-wiimote-*.c` + sysfs ABI doc | Reference driver, WBB support since 2013 | GPL-2.0 | Read only |
| xwiimote | Userspace library over the kernel driver | Verify | Read only |
| wiiuse and forks with WBB support | C library | GPL-3.0 (ambiguous LGPL variant) | Read only |
| WiimoteLib / WiiBalanceWalker | C#, Windows, WBB support | MS-PL | Read only |
| Dolphin | Real Wiimote/WBB I/O on 3 OSes | GPL-2.0+ | Read only |
| Bluepad32 | ESP32 host with WBB support | Apache-2.0 (+ BTstack terms) | Dependency candidate |
| `wii-balance-board-pi` (npm) | Small Python/Node reference | ISC | Read |
| Research papers (§23) | Accuracy, geometry, timing, metrics | — | Citations |

### 8.3 Known facts at design time (to be completed by the protocol thread)

| ID | Fact | Value | Confidence |
|---|---|---|---|
| PRT-01 | Board identity | Presents as a Wii Remote with a permanently attached extension | confirmed |
| PRT-02 | Bluetooth name | `Nintendo RVL-WBC-01` | probable |
| PRT-03 | HID IDs | VID `0x057E`, PID `0x0306` | probable |
| PRT-04 | Extension ID (6 bytes at `0xA400FA`) | `00 00 A4 20 04 02` | probable |
| PRT-05 | Calibration block | 24 bytes at `0xA40024`: 0 kg ×4, 17 kg ×4, 34 kg ×4, each u16 big-endian, order TR, BR, TL, BL. The kernel reads it as 2×12 bytes. | confirmed |
| PRT-06 | Weight conversion | Piecewise linear: below the 17 kg point `17·(raw−c0)/(c17−c0)`, else `17+17·(raw−c17)/(c34−c17)` | confirmed |
| PRT-07 | Sensor data | 4 × u16 big-endian in extension bytes 0–7, order TR, BR, TL, BL | probable |
| PRT-08 | Temperature and battery bytes | Extension bytes 8 and 10 | verify |
| PRT-09 | Reporting mode | `0x32` continuous gives 8 extension bytes; a longer mode (e.g. `0x34`) is needed for temperature/battery | verify |
| PRT-10 | Power LED | Output report `0x11`, bit `0x10` | probable |
| PRT-11 | Front button | Wii Remote "A" bit (core buttons mask `0x0008`) | probable |
| PRT-12 | Linux driver behaviour | Applies calibration itself; `bboard_calib` sysfs (since 3.11); clamps below the 0 kg point to 0; ignores temperature | confirmed |
| PRT-13 | Bluepad32 | Supports the 4 sensors + temperature, on the original ESP32 only | confirmed |
| PRT-14 | Pairing PIN | Host address reversed (SYNC button) / board address reversed (temporary) | verify |
| PRT-15 | Timing | Irregular sampling; inter-sample intervals cluster around 1–5, 18 and 28 ms | confirmed (literature) |
| PRT-16 | Accuracy | Force ±9.1 N, COP ±4.1 mm (Bartlett et al. 2014) | confirmed |
| PRT-17 | Sensor spacing | Left-right 433 mm; front-back **228 vs 238 mm (conflicting sources)**; physical orientation of "top" | verify |
| PRT-18 | Maximum rated load | ~150 kg | verify |
| PRT-19 | Temperature compensation | Formula and reference temperature location unknown | research |
| PRT-20 | Battery level mapping | Raw value → % unknown for the WBB | research |

---

## 9. Simulator (`packages/simulator`)

**Level 1 — device (`VirtualBoard`).** A byte-accurate state machine.
- Memory map with a configurable **board profile**: calibration values, sensor gain/offset errors, BT name and address.
- Handles output reports `0x11` (LEDs), `0x12` (reporting mode), `0x15` (status request), `0x16` (write memory), `0x17` (read memory). Anything else is acknowledged or ignored as the dossier specifies.
- Emits `0x20` status, `0x21` read responses (16-byte chunks, error codes), `0x22` acknowledgements, and data reports (`0x32`/`0x34`) following a timing model.
- Also models extension initialisation writes, button events, and power-off after inactivity (to verify).

**Virtual Link.** Emulates the dongle's serial protocol, both in memory and over a pseudo-terminal (pty), so the Rust serial transport is exercised in CI.

**Level 2 — body and environment.**
- Mass and foot placement.
- COP sway as a 2-D stochastic process (e.g. Ornstein–Uhlenbeck / inverted pendulum), with parameters per condition: eyes open/closed, foam, single leg.
- Events: step on/off (ramps), lean to a target, sit-to-stand force pattern, jump (zero load during flight), weight-shift asymmetry.
- Sensor model: gain/offset error, quantisation, thermal drift, noise.
- Transport model: inter-sample interval distribution (from literature, then from golden traces), packet loss, bursts, disconnects, low battery.

**Level 3 — replay.** Plays `.blrec` files (real or simulated) through the Transport contract, at real time or accelerated.

**Determinism.** Seeded PRNG and a virtual clock. Every scenario is reproducible by seed, and tests run faster than real time.

**Ready-made scenarios:**
- simple weighing, child of 25 kg, person of 140 kg;
- Romberg eyes open → eyes closed;
- post-operative patient at 70/30;
- low battery, disconnect mid-test;
- sit-to-stand, jump.

**Control panel** (desktop dev mode + web demo): sliders for mass, COP x/y, sway, noise and battery; buttons for step on/off, front button and disconnect; a scenario picker.

**Conformance and fidelity.** Every PRT fact has at least one test. At M2, a **"real vs simulated" fidelity report** compares golden traces with the simulator: init transcripts, calibration behaviour, interval distributions, noise spectra. The simulator is then tuned to match.

---

## 10. Signal processing and clinical methods

### 10.1 Pipeline
1. Frames → gap detection.
2. Resampling to a uniform 100 Hz (linear interpolation; gaps over 50 ms are flagged, never interpolated).
3. Zero-phase low-pass filter for COP metrics: 4th-order Butterworth, 10 Hz by default, configurable.
4. Metrics.

### 10.2 Weighing
- **Occupancy:** `total > 5 kg`.
- **Stability:** rolling 1 s standard deviation `< 0.1 kg` (tunable). The displayed value then locks on the mean of the stable window.
- **Tare:** captured on an empty board.
- **Optional correction:** a per-board user factor from a known-weight check.

### 10.3 Metrics (conventions of Prieto et al. 1996)
- Path length (total excursion).
- Mean velocity (total, AP, ML).
- RMS distance (AP, ML) and range (AP, ML).
- 95 % confidence ellipse area.
- P2: mean frequency and 95 % power frequency.
- Romberg quotient (eyes closed / eyes open) for path length and area.
- Weight distribution (left/right %, front/back %) and asymmetry index.

### 10.4 Clinical test protocols
- Defined as **versioned data files** in `packages/clinical/protocols/`, containing: conditions, durations, trials, settle time, FR/EN instructions, metrics and quality rules.
- Example: Romberg = 2 conditions × 3 trials × 30 s, with a 5 s settle.
- Every metric's formula and reference is documented in `docs/clinical/methods.md`. Each is unit-tested against hand-computed cases and public reference data (e.g. Santos & Duarte 2016, license to verify before use).

### 10.5 Quality flags
Each result carries one of: `complete`, `interrupted`, `noisy`, `low-battery`, `clipped`, `overload`. **No result is ever shown without its flag.**

---

## 11. Error handling

| Situation | Detection | Behaviour |
|---|---|---|
| Link unplugged / not found | Serial enumeration, I/O error | Clear message + troubleshooting link; keep polling |
| Board not answering pairing | Timeout | Assistant with retry, SYNC-button instructions, Link suggestion |
| Connection lost | No report for > 500 ms | `reconnecting` with exponential backoff (0.5 s → 5 s). The recording is marked `interrupted`; the running test pauses or aborts per its protocol rules. |
| Calibration missing or invalid | Read error, or the 0 < 17 < 34 kg points are not monotonic | Retry ×3 → cached calibration for this board (keyed by address) → otherwise measurements are blocked |
| Low battery | Status report | Warning; below the threshold (fixed at J+21) results are flagged `low-battery` |
| Overload | Total > rated load | Warning; results flagged `overload` |
| Values below the 0 kg point | Raw < c0 | Allowed as negative in our math (unlike the Linux driver), flagged `clamped` if extreme |
| Irregular timing | Interval statistics | Resampling, gap flags, packet-loss rate shown |
| Link firmware mismatch | `HELLO_ACK` version | Prompt to update via the web flasher |
| Storage failure | DB/FS errors | Never lose silently: keep the in-memory recording and offer an immediate export |
| Unexpected exception | Error boundary | Friendly screen + "copy diagnostics" (no personal data) |

---

## 12. Testing strategy

| Layer | Tooling | Content |
|---|---|---|
| Pure logic (protocol, device, signal, clinical, link-protocol) | Vitest + fast-check | Hand-computed cases plus property tests (decode∘encode = id, COP always inside the board, total = Σ sensors, calibration monotonicity…). **Coverage ≥ 90 % lines.** |
| Simulator | Vitest | One test per PRT fact; deterministic scenarios by seed |
| Driver + simulator | Vitest | Fault scenarios: disconnects, lost reports, jitter, bad calibration, low battery |
| Clinical metrics | Vitest | Reference values; public datasets; tolerances documented |
| UI end-to-end | Playwright on the web build with the simulator | Connect → weigh → Romberg → PDF → export. Screenshot baselines; screenshots attached to PRs. |
| Rust | `cargo test`, `clippy -D warnings`, `rustfmt --check` | Unit tests; serial transport against the virtual Link over a pty; compile + tests on Windows, macOS and Linux |
| Firmware | ESP-IDF build in CI + host-side unit tests | Framing codec against the shared test vectors |
| Packaging | CI | Installers build on every release; macOS architecture guard (§14.3) |
| Real hardware | `docs/hardware/test-plan-j21.md` | Step list with expected results. Results are filed through `/hw-report` and become issues; recordings become golden traces. |

**CI matrix:** `ubuntu-latest`, `windows-latest`, `macos-latest` (Apple Silicon), plus `windows-11-arm` for release builds.

---

## 13. Health data and regulatory positioning

- **GDPR (health data, art. 9):**
  - Data stays local. No cloud, no telemetry.
  - Patients are identified by pseudonyms.
  - Full export and deletion per patient.
  - Database encryption and backups come in P2 (DAT-01).
  - Diagnostics never contain personal data.
- **EU MDR:** software intended for diagnosis or monitoring is a medical device. BalanceLab is positioned as a **non-medical tool for education, research and rehabilitation support**, with no diagnostic claims and no risk scores. This disclaimer appears in the README, on the first-run screen and in every PDF report footer:
  > "BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis."
- **Honest limits:** the board's accuracy (PRT-16) and irregular timing (PRT-15) are stated in the docs and in reports.

---

## 14. Distribution, signing and platform support

### 14.1 Release artifacts

| Platform | Artifact | Notes |
|---|---|---|
| Windows 11 x64 | `.exe` (NSIS) + `.msi` | `.msi` for IT departments |
| Windows 11 ARM64 | `.exe` | Built on `windows-11-arm` runners (free for public repos) |
| macOS | **Universal `.dmg`** (arm64 + x86_64) | Native on Apple Silicon and on Intel. No Rosetta is ever involved. |
| Linux x64 | `.AppImage` + `.deb` | Ubuntu LTS targets |
| Link firmware | `.bin` + web flasher page | |
| Web demo | GitHub Pages | Simulated board; Link via Web Serial |

### 14.2 Signing roadmap
- **v0.1:** unsigned. macOS builds are still ad-hoc signed, which Apple Silicon requires. README and release notes explain the first-launch steps:
  - Windows: *More info → Run anyway*.
  - macOS: *System Settings → Privacy & Security → Open Anyway*.
- **After v0.1:** apply to **SignPath Foundation** (free Authenticode signing for OSS). Requirements: public repo, OSI license, fully automated CI builds, MFA for all members, at least one published release, a published code signing policy, and an attribution line.
- **Later (v0.2, physiotherapist pilots):** **Apple Developer Program** (99 USD/year) for notarization. The owner also plans to use it for a future mobile app.
- **P2:** Tauri updater key (free, separate from OS signing).
- **From day 1:** the CI release pipeline has slots for signing secrets, so enabling signing only means adding secrets.

### 14.3 Platform support policy (`docs/support-policy.md`)
- **macOS:** the last 3 major versions (as of 2026-12: 15, 26, 27). Apple Silicon is first-class.
- **Intel Macs** (which stop at macOS 26): best effort via the universal binary, for as long as CI can test them. GitHub's last Intel macOS runner (`macos-15-intel`) is expected until about fall 2027; the policy is re-evaluated then.
- **Rosetta:** never rely on it. Apple: macOS 27 is the last release with full Rosetta; macOS 28 keeps only a limited version for old games; macOS 26.4+ already warns users. **CI guard:** the release fails if any Mach-O binary in the `.app` lacks an `arm64` slice, or (while Intel is supported) an `x86_64` slice (`lipo -archs`).
- **Windows:** Windows 11 x64 and ARM64. Windows 10 is not supported (end of support, consumer extended updates ended in October 2026).
- **Linux:** current Ubuntu LTS releases (22.04, 24.04) and derivatives.
- **Web demo:** Chrome/Edge for hardware (Web Serial/WebHID); other browsers get the simulator only.

### 14.4 Platform watch (automated)
- A monthly GitHub Actions workflow queries `endoflife.date` (macOS, Windows, Ubuntu, Node.js, and the other platform dependencies) and GitHub runner image deprecations.
- It opens or updates a `platform-watch` issue **6 months before** any end-of-life that affects the support policy.
- Dependabot keeps dependencies current.
- The Lead thread reviews the support policy every quarter.

---

## 15. Open-source repository setup

### 15.1 Licenses

| Part | License |
|---|---|
| App + firmware code | **MIT**. The copyright line becomes "2025-2026 Antoine Perederii and BalanceLab contributors". |
| Hardware (case, PCB) | **CERN-OHL-P-2.0** |
| Docs + clinical protocols | **CC BY 4.0** |
| Third parties | `THIRD_PARTY_NOTICES.md`, generated in CI from dependency metadata. The firmware notices include the BTstack terms if Bluepad32 is chosen. |

### 15.2 Files
- `README.md` (EN) + `README.fr.md`, with screenshots, a "Try the demo" button, download links, the medical and trademark disclaimers, and first-launch instructions.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1), `SECURITY.md`, `SUPPORT.md`, `CHANGELOG.md` (generated), `CITATION.cff`.
- `CLAUDE.md`, `.claude/` (commands, agents, rules).
- `docs/`: spec, ADRs, protocol dossier, clinical methods, support policy, setup guides, test plans, agent prompts.
- `.github/`: issue forms (bug, feature, hardware test report, clinical protocol proposal, agent task), PR template, `CODEOWNERS`, `dependabot.yml`, workflows.

### 15.3 Branches and releases
- `main` holds released versions. `dev` is the integration branch and is set as the **default branch**, so PRs target it by default.
- Work branches: `feat/<issue>-<slug>`, `fix/…`, `docs/…`, `spike/…`.
- Conventional Commits with squash merge.
- `release-please` runs on `main`: it produces the version, changelog and tag; the release workflow builds all artifacts and attaches them to the GitHub Release; Pages is deployed.

### 15.4 Labels
- `type:` feat · bug · docs · research · spike · chore · test · refactor · epic
- `area:` protocol · simulator · device · signal · clinical · storage · games · controller · ui · desktop · firmware · hardware · ci · release · docs
- `prio:` P0 · P1 · P2 · P3
- `size:` S · M · L
- `status:` triage · ready · in-progress · blocked
- Flags: `agent-ready` · `needs-human` · `needs-hardware` · `review:approved` · `platform-watch` · `good first issue` · `help wanted`

### 15.5 Milestones (target dates)

| Milestone | Target |
|---|---|
| M0 Foundations | 2026-12-22 |
| M1 MVP for hardware test (v0.1.0-rc) | 2027-01-05 |
| M2 Hardware validation (v0.1.0) | 2027-01-15 |
| M3 Health/Physio (v0.2.0) | 2027-02-28 |
| M4 Games & Controller (v0.3.0) | 2027-03-31 |
| M5 Advanced (v0.4+) | Q2 2027 |
| Lab | unscheduled |

The end-of-year holidays fall inside M0–M1. Threads keep working, but the owner answers `needs-human` items in batches.

### 15.6 Project board (GitHub Projects)
- **Status** column: Backlog → Ready → In progress → In review → Done.
- **Fields:** Priority, Size, Area, Milestone.
- **Views:** Board, Roadmap, "Needs you" (`needs-human` / `needs-hardware`).
- **Built-in workflows:** auto-add from the repo, closed → Done, merged → Done.
- **Constraint:** Claude cloud sessions cannot call the GitHub GraphQL API that Projects require. Therefore:
  - the owner creates the board once (checklist in §17);
  - **labels are the source of truth**;
  - a `project-sync` workflow (using secret `PROJECT_TOKEN`) mirrors labels and PR state into the board's Status.

### 15.7 Rulesets
- **`main`:** PR required (0 approvals), required status checks, linear history, no force-push, no deletion.
- **`dev`:** PR required, required checks including `review-gate`, no force-push, no deletion. Auto-merge allowed.
- Threads act with the owner's identity, so GitHub cannot technically separate them from the owner. **"Only the owner merges into `main`" is enforced by the agent rules**, not by GitHub.

### 15.8 Security
- Private vulnerability reporting, dependency graph, Dependabot alerts and security updates.
- Secret scanning + push protection.
- CodeQL default setup (JS/TS, Rust, Actions).
- Actions pinned by SHA; OpenSSF Scorecard.

---

## 16. Claude Code Project kit and autonomy model

### 16.1 Principle: the project's brain lives in the repo
Every thread loads at start:
- `CLAUDE.md`, `.claude/CLAUDE.md` and `.claude/rules/`;
- the skills, agents and commands under `.claude/`.

The Project settings stay short and point to the repo. **Note:** in cloud threads, permission rules and `env` in `.claude/settings.json` are **not applied**, so every rule goes in `CLAUDE.md`, `.claude/rules/` and the Project instructions.

### 16.2 Kit contents (to be produced in the implementation plan)

| File | Purpose |
|---|---|
| `docs/setup/claude-project-instructions.md` | Text to paste into *Project settings → Memory → Project instructions* (≤ 16,000 chars) |
| `CLAUDE.md` | Repo map, commands, conventions, Definition of Done, pitfalls |
| `.claude/rules/*.md` | `git-workflow`, `clean-room`, `medical-and-trademark`, `testing`, `communication` |
| `.claude/commands/` | `/next-issue` (claim the next `agent-ready` issue), `/ship` (checks + PR), `/review-pr`, `/hw-report` (turn a hardware report into issues), `/groom` (split/label/ready issues), `/release-check` |
| `.claude/agents/` | `protocol-researcher`, `simulator-engineer`, `ui-engineer`, `rust-native-engineer`, `firmware-engineer`, `clinical-scientist`, `qa-release`, `reviewer` |
| `docs/agents/thread-prompts.md` | Starter prompt for each thread (§16.4) |
| `docs/setup/claude-environment.md` | Environment name, allowed hosts, setup script (§16.3) |
| `docs/setup/github-checklist.md` | Owner checklist (§17), click by click |

### 16.3 Cloud environment "BalanceLab"

**Network:** Limited, with *Allow package managers* ticked, plus these allowed domains (20, the maximum):

```
wiibrew.org, www.wiibrew.org, elixir.bootlin.com, git.kernel.org, lore.kernel.org,
pmc.ncbi.nlm.nih.gov, www.ncbi.nlm.nih.gov, physionet.org, zenodo.org,
docs.espressif.com, dl.espressif.com, components.espressif.com, bluepad32.readthedocs.io,
v2.tauri.app, docs.rs, developer.apple.com, learn.microsoft.com, endoflife.date,
code.claude.com, dolphin-emu.org
```

**Setup script:** left empty at creation. The Foundations thread proposes it once the toolchain exists, after testing it. Draft:

```bash
#!/usr/bin/env bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y --no-install-recommends \
  libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev \
  libssl-dev patchelf libudev-dev libusb-1.0-0-dev pkg-config
corepack enable
if [ -d BalanceLab ]; then (cd BalanceLab && pnpm install --frozen-lockfile); fi
```

The ESP-IDF toolchain is installed on demand by firmware threads (`tools/firmware/setup-idf.sh`), not in the setup script.

### 16.4 Threads and launch order

| When | Thread | Scope |
|---|---|---|
| Day 1 (alone) | **T1 Foundations** | Removes the archived prototype files; monorepo, tooling, CI skeleton, package stubs with contracts, Tauri + web shells, `CLAUDE.md` finalisation, setup script. **Bootstrap exception:** the owner reviews and merges T1's PR, because neither the Reviewer thread nor the rulesets exist yet. |
| Week 1 (parallel) | **T2 Protocol & Simulator** | Dossier, simulator L1/L2, `device` driver |
| | **T3 Link firmware** | Stack spike + ADR, serial protocol + test vectors, firmware v0 |
| | **T4 Windows Bluetooth** | Pairing assistant + HID transport (CI on Windows) |
| | **T5 macOS Bluetooth** | IOBluetooth spike, documented outcome |
| | **T6 UI** | Design system, Measure screens on the simulator |
| Weeks 2–3 | **T7 Measure & Recorder** · **T8 Distribution** (installers, Pages, platform watch, architecture guard) · **T9 Hardware test plan** | |
| Continuous | **T10 Reviewer** | Reviews every PR against the Definition of Done |
| After M2 | Clinical (M3), Games & Controller (M4), Hardware (case/PCB) | |
| Any time | Generic: "take the next `agent-ready` issue" | |

The owner talks to the **Project coordinator**, which launches and monitors threads with these prompts. Start with 3–5 parallel threads.

**Coordination rules:**
- One thread per area.
- An issue is claimed with `status:in-progress` plus a comment.
- Small PRs; rebase on `dev` before opening.
- Contracts (Transport, Frame, Link protocol) change only through an ADR.

### 16.5 Autonomy and merge policy (option A, approved)
- Threads may create branches, commit, push work branches, open PRs to `dev`, comment on and label issues, and **merge their PR into `dev` themselves** when:
  - CI is green, **and**
  - the Reviewer thread has applied `review:approved` after its checklist. A `review-gate` CI check verifies the label.
- Threads **never**:
  - push directly to `main` or `dev`, or merge into `main`;
  - force-push or rewrite history;
  - change repo settings, rulesets or secrets;
  - copy GPL code or use Nintendo assets;
  - make medical claims or fabricate data or results.
- **The owner** merges `dev → main` (the release PR) and answers issues labelled `needs-human`. Threads @-mention the owner only for `needs-human` escalations.
- **This explicit grant** in the Project instructions authorises autonomous commits for this project, overriding the owner's general "never commit without asking" preference **for this repository only**.

### 16.6 Definition of Done (every PR)
- [ ] Linked issue; acceptance criteria met.
- [ ] Tests written first or alongside; all CI checks green; coverage threshold kept.
- [ ] Docs updated (protocol facts cited with PRT IDs, ADR for contract changes, user docs for UI changes).
- [ ] Screenshots for UI changes; recording or scenario for device changes.
- [ ] No GPL code copied; no Nintendo assets; no medical claims.
- [ ] Conventional Commit title; small, focused diff.

### 16.7 Hardware day (J+21)
- A thread can work **on the owner's own computer** through Remote Control, with the board plugged in. It runs the test plan with the owner, records `.blrec` traces, and opens a PR with golden traces and the fidelity report.

---

## 17. Owner checklist (human steps)

> **Superseded on 2026-12-18 by [`docs/setup/github-checklist.md`](../../setup/github-checklist.md)**, which is the version to follow.
> - Decision D14 moves "Go public" (B6) into part A, before the first thread runs CI.
> - The branches `archive/prototype-2025` and `dev`, the labels, the milestones and the backlog are already created.
> - The tag `prototype-2025` is optional: the cloud session cannot push tags.
>
> The list below is kept for the record.

### A. Before the first thread
1. **Connect GitHub to Claude:** https://claude.ai/connect-github (already done if this session can see the repo).
2. **Install or verify the Claude GitHub App** on the repo:
   - Open https://github.com/apps/claude/installations/select_target → your account → *Only select repositories* → the repo → *Save*.
   - To check: GitHub → *Settings → Applications → Installed GitHub Apps → Claude → Configure*.
   - Renaming the repo keeps access.
3. **Archive the prototype and create `dev`:**
   - Create branch `archive/prototype-2025` and tag `prototype-2025` from the current `main`.
   - Create branch `dev` from `main`, then set it as the default branch (*Settings → General → Default branch*), so that the threads' PRs target `dev` from the very first one.
   - Claude can create the branches and the tag via the API once approved. Changing the default branch is a settings action for the owner.
4. **Settings → General:**
   - Rename to `BalanceLab`.
   - Description: *"Open-source balance & weight assessment for physiotherapy, compatible with the Wii Balance Board (not affiliated with Nintendo)."*
   - Topics: `balance-board`, `posturography`, `physiotherapy`, `rehabilitation`, `tauri`, `esp32`, `open-hardware`, `wii-balance-board`.
5. **Settings → General → Features:**
   - Issues ✓, Projects ✓, Wiki ✗.
   - Discussions ✓, with categories Announcements, Q&A, Ideas, Show and tell.
6. **Settings → General → Pull Requests:**
   - Allow merge commits ✗, Allow squash merging ✓ (default to PR title), Allow rebase merging ✗.
   - Always suggest updating PR branches ✓, Allow auto-merge ✓, Automatically delete head branches ✓.
7. **Settings → Actions → General:** Workflow permissions *Read and write* + *Allow GitHub Actions to create and approve pull requests* ✓ (needed by release-please).
8. **Settings → Pages:** Source *GitHub Actions*.
9. **Claude environment** (claude.ai/code → cloud environment menu → add an environment):
   - Name `BalanceLab`.
   - Network *Limited* + *Allow package managers* ✓ + the 20 domains of §16.3.
   - No variables. Setup script empty for now.
10. **Claude Project** (claude.ai/code → *Projects* → *New project*):
    - Name `BalanceLab`; repository: BalanceLab only.
    - *Project settings → Memory → Project instructions*: paste `docs/setup/claude-project-instructions.md`.
    - *Project settings → Environment*: `BalanceLab`.
11. **Start T1 Foundations** from the coordinator with its prompt (`docs/agents/thread-prompts.md`).

### B. Once the scaffold is merged (days 1–2)
1. Merge the T1 Foundations PR into `dev` after reviewing it (bootstrap exception, §16.4).
2. **Settings → Rules → Rulesets**, create two branch rulesets:
   - `protect-main` (target `main`): restrict deletions, require linear history, require a PR (0 approvals), require status checks (names provided by T1), block force pushes.
   - `protect-dev` (target `dev`): same as `protect-main`, plus the `review-gate` check, without linear-history.
3. **Settings → Code security:**
   - Private vulnerability reporting ✓, Dependency graph ✓.
   - Dependabot alerts ✓, Dependabot security updates ✓.
   - Secret scanning ✓ + Push protection ✓.
   - Code scanning → CodeQL *Default setup* ✓.
4. **Project board:**
   - Create it: *Your profile → Projects → New project → Board* "BalanceLab".
   - Status options: Backlog / Ready / In progress / In review / Done.
   - Fields: Priority (P0–P3), Size (S/M/L), Area.
   - Views: Board, Roadmap, "Needs you" (filter `label:needs-human,needs-hardware`).
   - *⋯ → Workflows*: enable *Auto-add to project* (repo BalanceLab), *Item closed* → Done, *Pull request merged* → Done.
   - Link it to the repo: repo → *Projects* tab → *Link a project*.
5. **Board-sync token:**
   - Create a classic personal access token with the `project` scope (fine-grained tokens may not reach user-owned projects).
   - Repo → *Settings → Secrets and variables → Actions*: add secret `PROJECT_TOKEN` and variable `PROJECT_NUMBER`.
6. **Go public:** *Settings → General → Danger Zone → Change visibility → Public*. The current history contains no secrets.
7. **Notifications:**
   - Repo → *Watch → Custom* → Issues, Pull requests, Releases, Discussions.
   - Install GitHub Mobile to receive `needs-human` mentions.

### C. After v0.1.0
1. Enable 2FA on GitHub if not already done (SignPath requirement).
2. Apply to SignPath Foundation; publish `docs/code-signing-policy.md`; add the secrets their docs require.
3. Later (v0.2): Apple Developer Program. Then add the secrets `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` (app-specific) and `APPLE_TEAM_ID`.
4. P2: generate the Tauri updater key; add `TAURI_SIGNING_PRIVATE_KEY` (+ password).

---

## 18. Hardware track

| ID | Item | Notes |
|---|---|---|
| HW-01 (P1) | Parametric 3D case for common ESP32 DevKits | OpenSCAD or CadQuery source; STL attached to releases |
| HW-02 (P2) | **BalanceLab Link** PCB | ESP32-WROOM-32E, USB-C, USB-UART bridge with native OS drivers (e.g. CP2102N), status LED, button. KiCad, CERN-OHL-P. BOM target < 10 €. |
| HW-03 (P3) | Direct load-cell ADC mod | Multi-channel simultaneous ADC for stable 100–1000 Hz sampling. Research only; voids the board. |
| CON-05 (P3) | BLE / Wi-Fi Link mode | Enables tablets and a future mobile app (Tauri 2 supports iOS/Android; iPhones cannot talk to the board over Bluetooth Classic directly). |

---

## 19. Roadmap (summary)

```
2026-12-16 ── M0 Foundations ──► 12-22 ── M1 MVP (P0) ──► 2027-01-05
2027-01-06  J+21 hardware day ── M2 validation + golden traces ──► 01-15  (v0.1.0)
            M3 Health/Physio (v0.2) ──► 02-28 ── M4 Games & Controller (v0.3) ──► 03-31
            M5 Advanced (Q2 2027) · Lab (unscheduled)
```

---

## 20. Risks and mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| macOS direct Bluetooth impossible | High | The Link is the primary path; the spike outcome is documented |
| Windows pairing flaky | Medium | Link; in-app assistant; documented manual pairing |
| Bluepad32 lacks raw passthrough | Medium | ESP-IDF option B, or the `BOARD_SAMPLE` degraded mode |
| BTstack licensing for commercial dongles | Low now | Prefer option B if viable; document the terms |
| Simulator diverges from reality | Medium | Golden traces + fidelity report at M2 |
| Owner's ESP boards are ESP8266/S3/C3 | Unknown | Photos to identify them; order an original ESP32 DevKit (~6 €) now |
| Parallel threads conflict | Medium | Area ownership, contracts via ADR, small PRs |
| Medical/regulatory exposure | Low | Disclaimers, no diagnosis or risk scores |
| Trademark complaint | Low | Name without "Wii", no Nintendo assets, clearance check before v1.0 |
| Unsigned installers scare users | Medium | First-launch guide; SignPath; Apple notarization at v0.2 |
| Platform deprecations (Rosetta, runners, Windows 10) | Certain over time | Support policy, architecture guard, monthly platform watch |
| Owner unavailable during holidays | Medium | `needs-human` batching; threads continue on other issues |
| Threads cannot drive GitHub Projects | Certain | Labels as source of truth + `project-sync` workflow |

---

## 21. Open questions (non-blocking)
1. Which ESP boards does the owner have? Photos pending. If needed, order an original ESP32 DevKit now so it arrives before J+21.
2. Does the owner have a regular Wii Remote? If so, the Link's Bluetooth path can be validated before J+21.
3. Final values for PRT-08/09/14/17/18/19/20 (protocol thread, then hardware day).
4. Foam pad specification for the four-condition test (HLT-05).
5. Physiotherapists willing to give feedback on v0.2.
6. Timing of the Apple Developer Program and of a mobile app (CON-05).

---

## 22. Decision log

| # | Decision |
|---|---|
| D1 | Restart from scratch; archive the prototype as `archive/prototype-2025` + tag |
| D2 | Product: low-cost physio/medical tool first; modules Measure, Health/Physio, Games, Controller, Lab |
| D3 | Deliverable: desktop app for Windows, macOS and Linux with installers on GitHub Releases, plus a web demo |
| D4 | Connectivity: ESP32 Link primary; Bluetooth direct as a bonus (Windows → Linux → macOS spike); Raspberry Pi bridge dropped |
| D5 | Stack: Tauri 2; all logic and UI in TypeScript; thin Rust layer for OS access |
| D6 | Name: BalanceLab; no "Wii" in the product name; descriptive compatibility only |
| D7 | Simulator: 3 levels (device, body, replay) + protocol dossier with ≥ 2 sources per fact |
| D8 | Priorities P0–P3 as in §5 |
| D9 | Quality: never show a result without a quality flag; data local only; not a medical device |
| D10 | Licenses: MIT (code), CERN-OHL-P-2.0 (hardware), CC BY 4.0 (docs); repo in English, UI FR/EN |
| D11 | Autonomy option A: threads merge into `dev` after CI + Reviewer; owner merges `dev → main` |
| D12 | Signing: unsigned v0.1 → SignPath after v0.1 → Apple Developer later |
| D13 | macOS: universal `.dmg` (arm64 + x86_64 native); never Rosetta; support policy + platform watch |
| D14 | Go public before the first thread runs CI, not after the scaffold. A private repository on GitHub Free lacks rulesets, Pages, secret scanning, CodeQL, private vulnerability reporting and `windows-11-arm` runners, and its Actions minutes are capped. |

---

## 23. References
- WiiBrew — *Wii Balance Board*, *Wiimote* pages. https://wiibrew.org/wiki/Wii_Balance_Board
- Linux kernel — `Documentation/ABI/testing/sysfs-driver-hid-wiimote`; `drivers/hid/hid-wiimote-modules.c`.
- Bluepad32 — supported gamepads. https://bluepad32.readthedocs.io/en/latest/supported_gamepads/
- Bartlett H.L., Ting L.H., Bingham J.T. (2014). Accuracy of force and center of pressure measures of the Wii Balance Board. *Gait & Posture* 39(1):224–228.
- Clark R.A. et al. (2010). Validity and reliability of the Nintendo Wii Balance Board for assessment of standing balance. *Gait & Posture* 31(3):307–310.
- Prieto T.E. et al. (1996). Measures of postural steadiness: differences between healthy young and elderly adults. *IEEE Trans Biomed Eng* 43(9):956–966.
- Shumway-Cook A., Horak F.B. (1986). Assessing the influence of sensory interaction on balance. *Phys Ther* 66(10):1548–1550.
- Bosco C., Luhtanen P., Komi P.V. (1983). A simple method for measurement of mechanical power in jumping. *Eur J Appl Physiol* 50:273–282.
- Csuka M., McCarty D.J. (1985). Simple method for measurement of lower extremity muscle strength. *Am J Med* 78:77–81.
- Santos D.A., Duarte M. (2016). A public data set of human balance evaluations. *PeerJ* 4:e2648.
- Apple — Upcoming changes to Rosetta support. https://developer.apple.com/news/?id=w5ngl9k2
- GitHub — macOS 13 runner closing down / `macos-15-intel`. https://github.blog/changelog/2025-09-19-github-actions-macos-13-runner-image-is-closing-down/
- GitHub — Windows arm64 hosted runners. https://github.blog/changelog/2025-04-14-windows-arm64-hosted-runners-now-available-in-public-preview/
- SignPath — open source. https://signpath.io/product/open-source
- Claude Code docs — Projects. https://code.claude.com/docs/en/claude-projects

---

## 24. Implementation decomposition

This spec covers several independent subsystems, so implementation is split into separate plans:

| Plan | Executed by | Content |
|---|---|---|
| **Plan 1 — Launch kit** (next step, this brainstorming session) | Claude, with the owner's approval for every outward action | Archive branch + tag + `dev` branch. The full Claude Project kit: Project instructions, `CLAUDE.md`, `.claude/` rules/commands/agents, thread prompts, environment and owner-setup guides. GitHub issue forms, PR template, labels, milestones, and the backlog issues for M0–M2 (`agent-ready`, with acceptance criteria). **No application code.** |
| **Plan 2 — Foundations (M0)** | Thread T1 | Its own implementation plan derived from §6, §12, §15 |
| **Plans 3+ — per milestone / epic** | Threads T2–T10 and later | One plan per epic (Link, Windows BT, macOS spike, simulator, UI, distribution, clinical, games…), each derived from this spec and the issue's acceptance criteria |
