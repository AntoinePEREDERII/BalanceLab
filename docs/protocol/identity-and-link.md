# Identity, Bluetooth link and pairing

Sources: see [sources.md](sources.md). Confidence levels: see [README.md](README.md#confidence-levels).

### PRT-01 — Board identity
- **Value:** The board speaks the Wii Remote protocol and behaves as a Wii Remote with a Balance Board extension permanently attached. Its weight data is exposed through that extension. It also emits reports for Wii Remote hardware it does not have (accelerometer, IR), with those fields zeroed.
- **Sources:**
  1. S1, sections "Summary", "HID Interface", "Extension Controllers".
  2. S4, `hid-wiimote-modules.c`, balance-board module header comment and probe (the kernel detects the board through its extension ID and loads only the board module).
- **Confidence:** confirmed
- **Verification:** conformance test `prt01_board_is_wiimote_with_extension` (the virtual board answers the Wii Remote reports and reports an extension as connected); J+21 step "Identity" (status report shows the extension flag, PRT-26).
- **Notes:** S4 warns that some third-party boards misbehave when normal Wii Remote hardware (IR, speaker) is accessed. The driver must touch only the extension, LED and status.

### PRT-02 — Bluetooth / HID name
- **Value:** `Nintendo RVL-WBC-01`.
- **Sources:**
  1. S1, section "HID Interface".
  2. S4, `hid-wiimote-core.c`, device-type detection by name (the same string maps to the balance-board type).
- **Confidence:** confirmed
- **Verification:** conformance test `prt02_board_name` (default board profile name); J+21 step "Discovery" (name seen by Windows and macOS scans).
- **Notes:** Wii Remotes report `Nintendo RVL-CNT-01` and `Nintendo RVL-CNT-01-TR` (S2, SDP information). Scanning should match the board name exactly and offer the others only as "not a balance board".

### PRT-03 — HID vendor and product IDs
- **Value:** VID `0x057E`, PID `0x0306`.
- **Sources:**
  1. S6, `docs/supported_gamepads.md`, section "Nintendo Wii Balance Board" (lists the board as `057e:0306`).
  2. S2, section "SDP information" (`0x057E` / `0x0306` for the original Wii Remote; the board implements the same protocol, S1).
  3. S4, `hid-ids.h` defines the same pair for the Wii Remote; the kernel still identifies the board by name or extension, not by PID.
- **Confidence:** probable
- **Verification:** conformance test `prt03_hid_ids`; J+21 step "Identity" (hidapi enumeration on Windows reads VID/PID).
- **Notes:** S2 is about the Wii Remote, not the board, so only S6 states it for the board directly. Never identify the board by PID alone: the Wii Remote has the same PID. Use the name (PRT-02) or the extension ID (PRT-04).

### PRT-13 — Bluepad32 support
- **Value:** Bluepad32 supports the board over BR/EDR: the four load sensors and the temperature byte. Among ESP32 chips, only the **original ESP32** supports every listed controller; ESP32-S3/C3/C5/C6/H2 support a subset (BLE only, so not the board). Bluepad32 also runs on Raspberry Pi Pico W / Pico 2 W, which support all listed controllers.
- **Sources:**
  1. S6, `docs/supported_gamepads.md` ("Nintendo Wii Balance Board": 4 corner sensors, internal temperature sensor, BR/EDR) and `README.md` (chip support note).
  2. S7, the parser reads the 6-byte extension ID, the calibration block and the 11 board data bytes, and converts with the 0/17/34 kg interpolation.
- **Confidence:** confirmed (as a statement about Bluepad32)
- **Verification:** none in the simulator (not a board fact); the Link firmware ADR (spec §7.2) settles it. J+21 step "Link" if the owner has an original ESP32.
- **Notes:** S6 and S7 are the same project, so this is one project's own claim plus its code. The BTstack licensing question is in spec §7.2, not here. The Pico W support is new compared with the spec table; it is not a BalanceLab target.

### PRT-14 — Pairing PIN
- **Value:** Legacy PIN pairing (no Secure Simple Pairing). The PIN is 6 binary bytes: the **host** adapter address in reverse byte order when the board's SYNC button is used (bonding, the board remembers the host), or the **board's** own address in reverse when pairing temporarily. Example: address `11:22:33:44:55:66` gives PIN bytes `66 55 44 33 22 11`. The interrupt channel must be opened only after authentication succeeds.
- **Sources:**
  1. S2, sections "Bluetooth Communication" and "Bluetooth Pairing" (Wii Remote; the board uses the same protocol per S1).
- **Confidence:** verify — **single-source**
- **Verification:** no simulator test (pairing is below the transport); J+21 step "Pairing" on Windows 11 (SYNC + host-address PIN) and on macOS.
- **Notes:** The Wii Remote's temporary mode is entered with buttons 1+2, which the board does not have; whether the board has a temporary mode at all is unknown. The PIN is binary, so OS pairing dialogs that expect text cannot be used. Keep both PIN variants selectable in the pairing code.

### PRT-21 — HID transport framing
- **Value:** Bluetooth HID over L2CAP: PSM `0x11` (control) and PSM `0x13` (interrupt / data). Output reports go over the interrupt channel. On the air, input reports carry the transaction header byte `0xA1` and output reports `0xA2` before the report ID. Through an OS HID API (hidapi, WebHID) the header is absent and the buffer starts with the report ID.
- **Sources:**
  1. S2, section "HID Interface".
  2. S7, output reports are built as `0xA2`, report ID, payload when sent on the raw L2CAP channel.
- **Confidence:** confirmed
- **Verification:** conformance test `prt21_rawreport_has_no_transaction_header` (simulator reports start with the report ID, as the `RawReport` contract in spec §6.3 requires); J+21 step "Link" (Link `REPORT_IN` bodies start with the report ID).
- **Notes:** The newer Wii Remote (RVL-CNT-01-TR) rejects commands sent with SET_REPORT on the control channel; always use the interrupt channel.
