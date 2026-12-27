# Hardware test plan — J+21 (2027-01-06)

Feature DOC-01 (spec §5). Issue #30. French one-page summary: [`test-plan-j21.fr.md`](test-plan-j21.fr.md).

This is the first time BalanceLab meets a real Wii Balance Board. Until now everything ran against the simulator. The day has three goals:

1. Check the success criteria **S1–S6** (spec §3).
2. Settle every protocol fact marked `verify` or `research` (spec §8.3, `docs/protocol/`).
3. Record real sessions (`.blrec`) that become golden traces and tune the simulator (#33, #34, #35).

The owner runs the plan on **Windows 11** and on an **Apple Silicon Mac (M2 Pro)**. A thread joins on the owner's computer through Remote Control with the "Hardware day" prompt (`docs/agents/thread-prompts.md`). The thread reads each step aloud, waits for the observation, and writes the results. Results are filed with `/hw-report` (section 10).

> BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.

---

## 1. How to use this plan

- **Step IDs** are stable. Reports, issues and commits cite them (`LNK-4`, `MEA-5`). New steps get the next free number in their part; an ID is never reused.
- **Result** of each step: `pass`, `partial`, `fail` or `skipped` (with the reason). A step is `pass` only with evidence: a recording, a screenshot, a log or a written reading.
- **Recordings.** 🔴 marks a step that needs a `.blrec` recording. Start recording **before** the action and stop after it. For a step that connects the board, turn on **Record from the start of the connection** on the Connection screen first, and save or discard the recording before the next try. Name files:

  `j21_<os>_<path>_<step>_<nn>.blrec`, for example `j21_win_link_MEA-5_01.blrec`

  with `<os>` = `win` or `mac` and `<path>` = `link` or `bt`. Keep every recording, including failed ones: a failed recording is evidence.

  A `.blrec` file never holds the Link LOG lines. Get them from the command-line tool, `python tools/firmware/link-cli.py <port> --log <file>` ([guide](../link/flashing-and-pairing.md)). Only one program can use the serial port at a time, so close the app's connection first and repeat the step.
- **People.** The subject is the owner, pseudonym `owner`. A volunteer takes part only with consent and is named `volunteer-1`, `volunteer-2`… Never write a real name in a file name, a note or a report.
- **Body weight is personal data.** Write absolute weights only in the private results sheet. Public reports (issues, PRs) give the **difference** board − reference, unless the owner decides otherwise for their own values.
- **Expected results** come from the dossier and the spec. When reality differs, that is a finding, not a failure of the day: write what you saw.
- **Never** edit a recording, drop samples, or mark a step passed from memory.

### Order of the day (about 5 h 30)

| Block | Parts | Computer | Time |
|---|---|---|---|
| 1 | Setup (SET) | both | 45 min |
| 2 | Link on Windows (LNK, including the protocol probes LNK-16…LNK-23) and measurements (MEA) | Windows | 2 h 30 |
| 3 | Windows Bluetooth direct (WBT) | Windows | 45 min |
| 4 | Link on macOS (MAC) | Mac | 45 min |
| 5 | macOS Bluetooth spike (MBT) | Mac | 30 min |
| 6 | Replay, release and CI checks (REC, REL), then `/hw-report` | either | 30 min |

LNK-22 (idle power-off) runs during the break between blocks 2 and 3: the board stays connected and untouched for 15 minutes.

The Link comes first because it is the primary path (spec §7.1). If the Link does not work at all, go on with WBT and MBT, then run the MEA steps on whichever path works, and record the path used.

---

## 2. Prerequisites and shopping list

Order anything missing **before 2026-12-26** so it arrives in time. Issue #31 tracks the ESP32.

| # | Item | Why | Notes |
|---|---|---|---|
| H1 | **Original ESP32 DevKit**: module ESP32-WROOM-32 or ESP32-WROVER, or chip ESP32-D0WD | The BalanceLab Link | The board uses Bluetooth Classic. **ESP32-S2, S3, C3, C6, H2 and ESP8266 cannot be used.** About 5–10 €. A spare is welcome. |
| H2 | **USB data cable** for the DevKit (micro-USB or USB-C, as on the board) | Flashing and serial | Many cheap cables carry power only. Test it: the serial port must appear (SET-2). |
| H3 | **Fresh AA batteries**, plus one used set if available | Power for the board; battery readings (PRT-20) | Check the count in the board's battery compartment. Note the brand. |
| H4 | **Reference bathroom scale**, ideally digital with 0.1 kg resolution | S1 | Use it on the same hard floor as the board. Note its model. |
| H5 | **Known weights**, about 5, 10, 20 and 30 kg in total | Linearity, sensor order, COP | Labelled dumbbells or plates, or packs of water bottles weighed beforehand on the reference scale (or a kitchen scale for small items). Write each mass down once, before the day. |
| H6 | Tape measure or ruler in mm, painter's tape and a marker | PRT-17 spacing, positions | |
| H7 | A hard, level floor area of about 1 × 1 m | All weighing | No carpet, no rug. |
| H8 | Phone camera | Evidence | Photos of labels, set-up and screens. |
| H9 | Optional: room thermometer | PRT-19 | Gives a reference for the temperature byte. |
| H10 | Optional: multimeter | PRT-20 | Battery voltage next to the raw battery value. |
| H11 | Optional: a regular Wii Remote | Earlier Link check | If available, the Link path can be tried before the day (spec §21). |
| H12 | A person of **60–90 kg** for S1 | S1 | The owner, or a consenting volunteer. |

**Computers.**
- Windows 11 PC with Bluetooth (note the adapter model in SET-4) and a free USB port.
- Mac with Apple Silicon (M2 Pro) on a supported macOS version (note it in SET-4), and a free USB port or adapter.
- Chrome or Edge on one of them, for the web flasher.

**Software ready the day before** (the thread checks this list on 2027-01-05 and tells the coordinator about any gap):

| Needed | Issue | Used in |
|---|---|---|
| Link firmware `.bin` and the web flasher page | #13, #17, #16 | SET-1 |
| Desktop installers for Windows x64 and macOS universal (release or release-PR build) | #26, #27 | SET-3, REL-1 |
| Link transports (Rust serial, Web Serial) | #15 | LNK, MAC |
| Board session with calibration, report modes, reconnection | #9 | all device steps |
| Connection screen, Measure screen, stable weighing, recorder | #21, #22, #24, #25 | LNK, MEA, MAC, REC |
| Windows Bluetooth pairing assistant and HID transport | #18 | WBT |
| macOS Bluetooth spike module (setting off by default) | #19 | MBT |
| A way to switch the reporting mode (`0x32` / `0x34`) and to see raw values on the day | #44 | MEA-9, WBT-4 |
| `.blrec` tools to read intervals and bytes from a recording | #10 | analysis after the day |

---

## 3. Setup (SET)

| ID | Do | Expected | Evidence |
|---|---|---|---|
| SET-1 | Flash the Link from the [web flasher](https://antoineperederii.github.io/BalanceLab/flasher.html): plug the ESP32 into the computer, open the page in Chrome or Edge, click Install, choose the serial port, accept or refuse the erase prompt (erasing removes the Link's Bluetooth bonds). If the page or Web Serial fails, use the esptool command of `docs/link/flashing-and-pairing.md` §4 and note why. Before J+21, if an ESP32-C6 or ESP8266 is at hand, try it too: the installer must refuse it. | The page shows firmware version, commit and SHA-256 before Install. The installer detects `ESP32`, writes, and reports success. An ESP32-C6 or ESP8266 is refused as unsupported, with nothing written. | Screenshot of the page and of the success dialog; firmware version and commit; screenshot of the refusal if tried. |
| SET-2 | Unplug and replug the Link on **Windows**. Open Device Manager → Ports (COM & LPT). | A COM port appears for the USB-serial chip (CP210x, CH340/CH9102 or FTDI); the LOLIN32 Lite is expected to show `USB-SERIAL CH340`. If no port appears, try another cable first (H2), then install the chip maker's driver (WCH for CH340/CH9102, Silicon Labs for CP210x) and note it. In the app, the port list shows the chip name next to the port (`transport_list`). | Screenshot; chip, driver version, and whether Windows installed it by itself. |
| SET-3 | Install BalanceLab on **Windows** and on the **Mac** from the installers. Follow the first-launch steps for unsigned builds (`docs/install.md`). | The app opens on both. The About screen shows the version and both notices. | Screenshots; version and commit. |
| SET-4 | Note the environment on both computers: OS version and build, Bluetooth adapter, app version, firmware version, board serial number (under the board). On the Mac: `sw_vers` and `system_profiler SPBluetoothDataType`. On Windows: `winver` and Device Manager → Bluetooth. | All noted in the results sheet. | Text. |
| SET-5 | Board preparation: fresh batteries in, board on the hard floor. The subject stands on the board facing its power-button edge, so that front = +y (MEA-2, MEA-7). Mark the board centre and the four corners with tape (section 5, MEA-2 and MEA-3). | The power LED lights when the power button is pressed. | Photo of the set-up. |

---

## 4. Link on Windows (LNK) — S1, primary path

Spec §7.2. Merged from #11, #13 and #15 (section 11).

| ID | Do | Expected | Facts | Evidence |
|---|---|---|---|---|
| LNK-1 | Plug the Link. Open the connection screen and choose the Link. | The app finds the Link, completes HELLO / HELLO_ACK and shows the Link protocol version, firmware version and Link Bluetooth address. | Link protocol §7.2 | Screenshot. |
| LNK-2 | Start a scan from the app. Press the **SYNC** button. Its location (expected near the batteries) is not in the dossier yet: note where it is, with a photo. | The board is found, with the Bluetooth name `Nintendo RVL-WBC-01`. | PRT-02 | Screenshot; name; photo of the SYNC button. |
| LNK-3 🔴 | Pair through the Link with the SYNC button (permanent pairing). | Pairing succeeds with PIN = host (Link) address reversed. The app shows "connected". If the firmware offers the temporary variant (PIN = board address reversed), try it as LNK-3b and note which works. | PRT-14 | Recording; Link LOG lines; which PIN rule worked. |
| LNK-4 🔴 | Let the app initialise the board. | The extension identifier reads `00 00 A4 20 04 02`. The 24-byte calibration block at `0xA40024` reads without error, and each sensor's points are increasing (0 < 17 < 34 kg). | PRT-01, PRT-04, PRT-05 | Recording (the reads are in it); calibration shown in the app or extracted afterwards. |
| LNK-5 | Watch the power LED during connection. | The LED follows the app's LED feedback (on when connected). | PRT-10 | Note or photo. |
| LNK-6 🔴 | Press the board's front (power) button briefly while connected. | The app shows a front-button event. The board stays connected. | PRT-11 | Recording; note. |
| LNK-7 🔴 | Live view, empty board, 30 s. | Four sensor values, total and COP update smoothly. The packet-loss indicator stays low. | PRT-07, PRT-15 | Recording. |
| LNK-8 🔴 | Reconnection 1: switch the board off with its power button, wait 10 s, switch it on and press the front button. | The app goes to `reconnecting` within about 0.5 s, retries with backoff (0.5 s → 5 s) and reconnects without SYNC. The recording is marked `interrupted`. | BRD-02, spec §11 | Recording; screenshot of the state. |
| LNK-9 🔴 | Reconnection 2: unplug the Link USB for 10 s, plug it back. | Clear "Link unplugged" message. The app finds the Link again and reconnects the board. | spec §11 | Recording; screenshot. |
| LNK-10 | Reconnection 3: close and reopen the app. | The app reconnects through the Link. The bond lives on the Link, so no SYNC press is needed. | PRT-14 | Note. |

**Link stack checks (#11).** They confirm the firmware stack chosen in ADR-002 (ESP-IDF Bluedroid HID host). They need only an original ESP32 flashed with the spike firmware `firmware/spikes/bluedroid-hidh` and a serial monitor at 921600 baud, so they can run before the full firmware (#13) exists, and earlier than J+21 if the owner has a board-compatible ESP32 and a Wii Remote (#31). Commands and output lines are in `firmware/spikes/README.md`.

| ID | Do | Expected | Facts | Evidence |
|---|---|---|---|---|
| LNK-S1 🔴 | Type `s`, press the board's SYNC button, then `c <board address>`. Repeat after `p board` if the first try fails. | `L pin reply (host address reversed)` then `L auth ok`. Note which PIN rule works. | PRT-14 | Serial log. |
| LNK-S2 🔴 | After LNK-S1, watch the lines up to `L connected`. Type `o 11 10`, then `o 11 00` (power LED on, then off: PRT-10). Then type `o 12 04 34` (continuous mode `0x34`, the driver's default, PRT-09) and stand on the board. Repeat with `o 12 04 32` and note any difference. | `L descriptor vid 057e pid 0306` then `L connected … outgoing`, no `E open failed`. The power LED follows the two `o 11` commands, which shows that output reports reach the board. After `o 12 04 34`, `I` lines start with report ID `34` and change with the load; after `o 12 04 32`, with `32`. If the connection drops right after the link comes up, note the last lines: it may be the role-switch problem of ADR-002. | PRT-03, PRT-09, PRT-10, PRT-21 | Serial log; note or photo of the LED. |
| LNK-S3 🔴 | Let `I` lines run for 60 s with someone standing still. Save the log. | Afterwards, the intervals between `I` timestamps are computed: rate and interval clusters are compared with PRT-15 (1–5, 18, 28 ms) and with WBT-5. | PRT-15 | Serial log file. |
| LNK-S4 🔴 | Switch the board off with its power button, wait 10 s, switch it on and press the power button again. Do not press SYNC. | `L connected … incoming`: the board reconnects to the Link by itself. | PRT-14 | Serial log. |

If LNK-S1 or LNK-S2 fails, flash `firmware/spikes/bluepad32-raw` and repeat them (connection is automatic during `s`). Write both results in the #11 follow-up; a change of stack needs a new ADR.

**Link firmware checks (#13).** They run the real Link firmware (protocol v1) with `tools/firmware/link-cli.py`, without the app, so they can run before #15 and before J+21 on one of the owner's boards (#31). The steps follow `docs/link/flashing-and-pairing.md` (French: `flashing-and-pairing.fr.md`). Start `link-cli.py <port> --log lnk-firmware.jsonl` once and keep the log for all five steps.

| ID | Do | Expected | Facts | Evidence |
|---|---|---|---|---|
| LNK-11 | Run `python -m esptool --port <port> chip_id`, then flash `balancelab-link-esp32.bin` at `0x0` (guide §3–§4). Start `link-cli.py`. | `Chip is ESP32-D0WD…`; esptool verifies the hash. `HELLO_ACK protocolVersion=1 firmwareVersion=0.1.0` with the Link's address and `capabilities=3`. The status LED lights (GPIO22 on the LOLIN32 Lite, active-low): if it does not, note which LED does, if any. | Link protocol §5 | Terminal output; note of the LED. |
| LNK-12 🔴 | `scan 10`, press SYNC, then `connect <address>` (host-pin). If it ends `disconnected`, repeat with `board-pin`. | `found` with the board's address; then `connecting`, `pairing`, `LOG pin reply (host address reversed)`, `connected`. Note which PIN rule works and any status number. | PRT-02, PRT-14 | `lnk-firmware.jsonl`; note. |
| LNK-13 🔴 | `out 11 10`, then `out 11 00`; then `out 12 04 34` and stand on the board; then `quiet` for 60 s and `verbose`. | The power LED follows the two `out 11` commands. `REPORT_IN` bodies start with report ID `34` (no `A1` header, PRT-21) and change with the load. The count after 60 s is in the thousands. | PRT-09, PRT-10, PRT-21 | Log; note or photo of the LED. |
| LNK-14 🔴 | From the log of LNK-13, compute the intervals between `tUs` values. | Irregular intervals, compared with PRT-15 (clusters 1–5, 18, 28 ms) and with LNK-S3. `tUs` only increases. | PRT-15 | Interval histogram. |
| LNK-15 🔴 | Switch the board off with its power button, wait 10 s, switch it on and press the power button. Do not press SYNC. Then unplug the Link USB for 10 s, plug it back, start `link-cli.py` again and repeat the board power cycle. | `LOG board connected to the Link` then `connected` both times: the bond survives a Link reset (stored in NVS). | PRT-14 | Log. |

**Protocol probes (#49).** They settle the dossier facts that the app never shows directly: status values, acknowledgements, the continuous flag, the init and read behaviour, the calibration CRC and the board's timing. They use `link-cli.py` like LNK-11…LNK-15, so every report in and out is in the log with its time. Run them right after LNK-15, with the board connected and **not yet initialised**: the power cycle of LNK-15 resets the extension, and LNK-19 needs it uninitialised. Keep the same log file.

- Hex lines are typed as shown. A `16` write is always 22 bytes: the 6 address and size bytes, then 16 data bytes, padded with `00`.
- After each probe, compare the log with the "Expected" column and with the simulator assumptions in `docs/protocol/verify-on-hardware.md`. Any difference is a finding: note it, do not repeat the probe until it matches.

| ID | Do | Expected | Facts | Evidence |
|---|---|---|---|---|
| LNK-16 🔴 | `out 15 00` (status request). Repeat once with the used battery set during MEA-9. | One `REPORT_IN` `20 BB BB LF 00 00 VV`. In `LF`, bit `0x02` (extension connected) is set, and bit `0x01` (battery nearly empty) is clear with fresh cells. Note `LF` and `VV` for each battery set. | PRT-01, PRT-20, PRT-24, PRT-26 | Log; `LF` and `VV` noted. |
| LNK-17 🔴 | `out 11 12` (LED on, ack request), then `out 11 11` (LED on, rumble bit), then `out 11 00`. | After `11 12`: one `22 BB BB 11 00` (acknowledge of report `0x11`, result `00`). After `11 11`: no error and nothing else changes, because the board has no rumble motor. The LED is on, then off. | PRT-22, PRT-29 | Log; note of the LED. |
| LNK-18 🔴 | Put a ~10 kg weight at the centre and do not touch it. `out 12 00 34` for 20 s, then `out 12 04 34` for 20 s. Count the `REPORT_IN` lines of each period (`quiet` counts them). | With `TT = 00`, reports come only when the data changes, so fewer of them. With `TT = 04`, they come continuously. Note both counts. | PRT-23 | Log; the two counts. |
| LNK-19 🔴 | Before any init: `out 17 04 a4 00 fa 00 06`. Then the init writes:<br>`out 16 04 a4 00 f0 01 55 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00`<br>`out 16 04 a4 00 fb 01 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00`<br>then `out 17 04 a4 00 fa 00 06` again. Then three reads in other spaces: `out 17 00 00 00 00 00 10` (EEPROM), `out 17 04 b0 00 00 00 01` (IR camera), `out 17 00 00 17 00 00 01` (past the EEPROM), and one write to an absent space: `out 16 04 b0 00 30 01 08 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00`. | First read: note the answer. The simulator assumes error `7` before the init. Each init write gets `22 BB BB 16 00`. The second read gives `21 BB BB 50 00 FA 00 00 A4 20 04 02`. EEPROM read: 16 bytes, error `0`. IR read: error `7`. Past the EEPROM: error `8`. Absent-space write: note the `22` result code. | PRT-04, PRT-25, PRT-27, PRT-28, PRT-29, PRT-32, PRT-35 | Log. |
| LNK-20 🔴 | `out 12 04 34`, then while reports flow: `out 17 04 a4 00 20 00 20` (calibration region, 32 bytes). Repeat the read 10 times, a few seconds apart. | Two `0x21` reports per read, 16 bytes each. Note whether `0x34` reports pause between the request and the last `0x21`. From the log times, note the delay from each `out 17` to its first `0x21`: its median and maximum. | PRT-33, PRT-36 | Log; pause yes/no; median and maximum delay. |
| LNK-21 🔴 | `out 17 04 a4 00 60 00 02` (reference temperature). Keep the calibration bytes of LNK-20. | Two bytes: `Tref`, then a byte seen as `01`. Afterwards, compute the standard CRC-32 of 28 bytes in this order: `0xA40024`–`0xA4003B`, then `0xA40020`–`0xA40021`, then `0xA40060`–`0xA40061`. Compare it with the big-endian u32 at `0xA4003C`. | PRT-19, PRT-34 | Log; CRC match yes/no. |
| LNK-22 🔴 | During the break after block 2: leave the board connected through the Link, unloaded, with no command and no button press, for 15 minutes. | Note whether the board disconnects and when, and the `LINK_STATE` status number. The simulator has no idle power-off by default. | PRT-37 | Log; time of the disconnect, if any. |
| LNK-23 🔴 | **Experimental.** One source reports this write fixing dead sensors; its effect is otherwise unknown (PRT-38, `research`, single-source). Skip it if in doubt. **Only if** a sensor stays constant in MEA-2 while its corner is loaded: write `out 16 04 a4 00 f1 01 aa 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00`, run the init of LNK-19 again, and repeat that corner of MEA-2. | Note whether the sensor now follows the load. If MEA-2 shows four working sensors, mark this step `skipped (not needed)`. | PRT-38 | Log; before and after values. |

---

## 5. Measurements (MEA) — S1 and the `verify` facts

Run on the Link path on Windows. Repeat MEA-5 on the Mac (MAC-5). Before each block, tare on the empty board unless the step says otherwise.

| ID | Do | Expected | Facts | Evidence |
|---|---|---|---|---|
| MEA-1 🔴 | Empty board, no tare, 30 s. Then tare and record 30 s more. | Before tare the raw values show each sensor's offset from its 0 kg point (they may be slightly negative: we keep them, spec §11). After tare the total stays near 0 kg. | PRT-05, PRT-06 | Recording. |
| MEA-2 🔴 | **Sensor order and "top".** Put a ~10 kg known weight about 5 cm inside each corner in turn, 10 s each: front-right, back-right, front-left, back-left ("front" = power-button side, "right" = the subject's right when facing the power button). | One sensor carries most of the load each time. Hypothesis to confirm: TR = front-right, BR = back-right, TL = front-left, BL = back-left. The COP dot moves to the same corner on screen (+x right, +y front). | PRT-07, PRT-17 (orientation), coordinate invariant | Recording; a photo per corner; which sensor peaked. |
| MEA-3 🔴 | **Sensor spacing.** Measure, in mm, the centre-to-centre distance of the board's feet: left-right (front pair and back pair) and front-back (left pair and right pair). Then put the ~10 kg weight at the marked centre (10 s), then 100 mm to the right of centre (10 s), then 100 mm towards the front (10 s). | Left-right ≈ 433 mm. Front-back is either ≈ 228 or ≈ 238 mm: this step decides. At the centre the COP is near (0, 0); at the offsets it reads ≈ +100 mm in x, then in y, within PRT-16 accuracy (±4.1 mm) plus placement error. | PRT-17, PRT-16 | Photos with the tape; four distances; recording. |
| MEA-4 🔴 | **Known weights.** Centre the known weights, adding them one by one to about 5, 10, 20 and 30 kg. Hold each 15 s. | Each displayed value is within about ±1 kg of the known mass (board accuracy ±9 N, PRT-16). The error does not jump at 17 kg, which would point at the piecewise conversion. | PRT-06, PRT-16 | Recording; table: known mass, board value. |
| MEA-5 🔴 | **S1 weighing.** The 60–90 kg subject, same clothes, no shoes. (a) Weigh 3 times on the reference scale, stepping off between readings. (b) Weigh 3 times on the board, stepping off between, and wait for the stability lock each time. | Locked weight with its quality flag `complete` each time. \|mean board − mean reference\| ≤ **1.0 kg**. | S1, MES-02 | Recording of the board weighings; private sheet with the six readings; difference for the report. |
| MEA-6 🔴 | **Quiet standing, 60 s.** The subject stands still, feet on marked positions either side of the centre, eyes open. | No gap over 500 ms. Sample intervals are irregular and cluster around 1–5, 18 and 28 ms (checked after the day from the recording). Report rate noted. | PRT-15, #11 (report rate) | Recording. |
| MEA-7 🔴 | **Weight shift, 30 s.** Slowly lean right, left, forward, back, then return to centre. | The COP follows: right = +x, forward = +y. No sign error. | coordinate invariant | Recording. |
| MEA-8 🔴 | **Step on and off** three times, at a normal pace. | Below 5 kg nothing locks. The weight unlocks when the subject moves or steps off, and locks again when still. | spec §10.2, MES-02 | Recording. |
| MEA-9 🔴 | **Battery and temperature.** Record 2 min in reporting mode `0x34`, then 2 min in mode `0x32` (diagnostics view, #44). Ask for a status report in each. If possible repeat 1 min with the used battery set (and measure its voltage). Note the room temperature. | Mode `0x34` carries the temperature and battery bytes at extension bytes 8 and 10; mode `0x32` carries only the 8 sensor bytes. The raw values are noted for each battery set. | PRT-08, PRT-09, PRT-19, PRT-20, spec §11 (low-battery threshold) | Recordings; raw values; voltage and temperature if measured. |
| MEA-10 | **Rated load.** Read the label under the board. **Do not load the board beyond it.** | The maximum load printed on the label is noted (expected ~150 kg). The overload flag is tested only in the simulator. | PRT-18 | Photo of the label. |

---

## 6. Windows Bluetooth direct (WBT) — S2

Spec §7.3. Merged from #18 (section 11). **Unplug the Link first**, so that the board cannot reconnect to it. What the assistant does at each step, and its failure ids: [`windows-bluetooth-pairing.md`](windows-bluetooth-pairing.md).

| ID | Do | Expected | Facts | Evidence |
|---|---|---|---|---|
| WBT-1 | Open the pairing assistant from the connection screen. Start the scan and press SYNC. | The assistant finds `Nintendo RVL-WBC-01`. | PRT-02 | Screenshot. |
| WBT-2 | Let the assistant pair. | Authentication with PIN = host adapter address reversed succeeds, the HID service is enabled, and the HID device appears. If the host PIN is refused twice, the assistant tries the board-address PIN by itself: note which one worked. | PRT-14 | Screenshot; the assistant's diagnostics (they name the PIN variant and the attempts). |
| WBT-3 | In Device Manager → Human Interface Devices, open the new device → Details → Hardware Ids. | `VID_057E` and `PID_0306`. | PRT-03 | Screenshot. |
| WBT-4 🔴 | Connect and let the app initialise. | Calibration reads; live values arrive. The diagnostics show which output-report method works (`WriteFile` or `HidD_SetOutputReport`). No init request hits the driver's 1 s command timeout (PRT-36): the app opens the HID device twice, one handle for reads and one for sends (#82), so a send does not wait for a read. | PRT-05, PRT-07, PRT-36 | Recording; method noted; init time noted (from `transport_open` to `streaming`, or from pressing Connect to the first live values). |
| WBT-5 🔴 | Quiet standing 60 s and one weighing with lock. | As MEA-6 and MEA-5 (b). The difference with MEA-5 is noted. | PRT-15, S1 | Recording. |
| WBT-6 🔴 | Switch the board off and on, press the front button. | The app reconnects without a new pairing. | BRD-02 | Recording. |
| WBT-7 | **On any failure:** collect, before retrying, (a) the app's "Copy diagnostics" text, (b) the filtered PowerShell `Get-PnpDevice` list (no personal device names), (c) a screenshot of Settings → Bluetooth & devices, (d) the adapter model and driver version. Then try the manual pairing procedure, once. Details of each log and the procedure: [`windows-bluetooth-pairing.md`](windows-bluetooth-pairing.md), sections 4 and 5. | The failure is documented with logs and the step where it stops. The known workaround is the Link (LNK). | S2 | Logs attached to the report. |
| WBT-8 | Clean-up: remove the board from Settings → Bluetooth & devices. | The board no longer appears there, so it cannot connect to Windows during the Mac tests. | — | Note. |

**S2 passes** if WBT-1 to WBT-6 pass, **or** if WBT-7 documents the failure with logs and the Link workaround works.

---

## 7. Link on macOS (MAC) — S1 on the Mac

Merged from #13 and #15 (section 11). Plug the same Link into the Mac.

| ID | Do | Expected | Facts | Evidence |
|---|---|---|---|---|
| MAC-1 | Plug the Link. In Terminal: `ls /dev/cu.*`. | A new port appears for the USB-serial chip: `/dev/cu.usbserial-…` with the driver built into macOS, or `/dev/cu.wchusbserial…` with the WCH driver. If none appears, try another cable, then install the chip maker's driver (WCH for CH340/CH9102, Silicon Labs for CP210x) and note it. Use the `cu.` device, not `tty.`. | — | Output pasted; whether a driver was installed, and which. |
| MAC-2 | Open the app, choose the Link. | HELLO / HELLO_ACK as LNK-1. | Link protocol | Screenshot. |
| MAC-3 🔴 | Connect the board. | The board reconnects through the bond stored on the Link, with no SYNC press. If SYNC is needed, note it and pair as LNK-3. | PRT-14 | Recording. |
| MAC-4 🔴 | Live view, empty board, 30 s; then tare. | As LNK-7 and MEA-1. | PRT-07 | Recording. |
| MAC-5 🔴 | **S1 weighing on macOS**: repeat MEA-5 with the same subject. | \|mean board − mean reference\| ≤ **1.0 kg**. | S1 | Recording; private sheet. |
| MAC-6 🔴 | Quiet standing 60 s. | As MEA-6. | PRT-15 | Recording. |
| MAC-7 🔴 | Unplug the Link for 10 s and plug it back. | As LNK-9. | spec §11 | Recording. |

**S1 passes** when LNK-1 to LNK-7, MEA-5 and MAC-1 to MAC-5 pass.

---

## 8. macOS Bluetooth direct spike (MBT) — S3

Spec §7.3, ADR `docs/adr/0005-macos-bluetooth.md` (#19). **Unplug the Link first.** The outcome is one of: **works**, **partial** (say up to which step) or **not feasible** (say where it stops). The ADR's "Outcome" table says which result gives which outcome.

**What to expect.** Public reports say Wii Remote pairing through the public macOS API times out on macOS 27, and that some remotes open their channels but send no input reports (ADR-0005, E3 to E5). A failure at MBT-4 or MBT-5b is therefore a valid, useful result. Note the macOS version (SET-4) next to every result.

**Two ways to run it.** Use the bundled app when the experimental option is wired into it (follow-up issue of #19). Otherwise, or if the app fails, use the probe from Terminal: it calls the same Rust code. It needs Rust (`rustup`) and a clone of the repository; macOS then asks **Terminal** for the Bluetooth permission. Commands below are run from the repository root.

```bash
cargo run -p bl-native-bt --example macos_probe -- scan
cargo run -p bl-native-bt --example macos_probe -- pair <address>            # SYNC PIN (PRT-14)
cargo run -p bl-native-bt --example macos_probe -- pair <address> --board-pin
cargo run -p bl-native-bt --example macos_probe -- stream <address> 10
# MBT-6: initialise the extension (PRT-32, writes of PRT-25), then continuous mode 0x32 (PRT-23)
cargo run -p bl-native-bt --example macos_probe -- stream <address> 60 \
  1604a400f00155000000000000000000000000000000 \
  1604a400fb0100000000000000000000000000000000 \
  120432 > mbt6.txt
```

The probe always sends a status request (`15 00`, PRT-24) first, then the hex reports given after the duration, in order. It knows no protocol itself.

| ID | Do | Expected | Facts | Evidence |
|---|---|---|---|---|
| MBT-1 | App: in the settings, turn on the experimental macOS Bluetooth option. Probe: skip. | The option exists and is off before you touch it. | #19 | Screenshot. |
| MBT-2 | Start the **bundled** app (not `pnpm tauri dev`), or the probe in Terminal. Start a scan. | macOS asks once for Bluetooth access, naming BalanceLab (or Terminal for the probe); grant it. If there is no prompt and the scan fails with "Bluetooth access was denied", open System Settings → Privacy & Security → Bluetooth and allow it. | `NSBluetoothAlwaysUsageDescription` | Screenshot of the prompt. |
| MBT-3 | Press SYNC during the scan (probe: `scan`). | The board is listed as `Nintendo RVL-WBC-01`, with its address. Note whether it shows `paired=true` already. | PRT-02 | Screenshot or output. |
| MBT-4 | Pair; press SYNC first (probe: `pair <address>`). If it fails, try once more with `--board-pin`. | "Paired" within 30 s. On failure, copy the error: "pairing timed out **without** a PIN request" is the known macOS 27 breakage (E3, E4); "**after** a PIN request" means macOS asked and the board refused the PIN. | PRT-14 | Output or app log. |
| MBT-4b | Optional, only if MBT-4 failed and you choose to: pair the board with another tool of your choice, then check that a new `scan` shows `paired=true`. BalanceLab does not ship or recommend such a tool. | The board is paired outside BalanceLab, so MBT-5 tests streaming alone. If you skip this, the outcome is "not feasible at pairing"; go to MBT-7. | ADR-0005 §6 | Note of the tool and version. |
| MBT-5 🔴 | Connect (probe: `stream <address> 10`). | "Channels 0x11 and 0x13 open." | PRT-21 | Output or app log. |
| MBT-5b 🔴 | Right after MBT-5, without touching the board. | At least one input report arrives: the probe sends `15 00` and should print a line starting with `20` (status report). If no report arrives within 5 s, the channels are open but macOS delivers no input (E5): "not feasible", go to MBT-7. | PRT-24, PRT-26 | Output. |
| MBT-6 🔴 | App: let it initialise, then 60 s quiet standing. Probe: run the 60 s `stream` with the three reports above and stand on the board. | App: calibration reads and live reports arrive, as LNK-4 and MEA-6. Probe: two `22 … 16 00` acknowledgements (PRT-29), then `32 …` lines whose bytes change when you shift your weight; the count at the end is in the thousands. | PRT-05, PRT-15 | Recording (app) or output saved to a file (probe). |
| MBT-7 | **On any failure:** the app's "Copy diagnostics" text or the probe's output, `log show --last 10m --predicate 'subsystem == "com.apple.bluetooth"' > mbt.log`, the macOS version, and the step where it stops. | The outcome and its evidence are documented. | S3 | Logs. |
| MBT-8 | Clean-up: remove the board from System Settings → Bluetooth, and turn the experimental option off. | — | — | Note. |

**S3 passes** when the outcome is documented with evidence, whatever it is.

---

## 9. Replay, release and CI (REC, REL) — S4, S5, S6

| ID | Who | Do | Expected | Criterion |
|---|---|---|---|---|
| REC-1 | owner + thread | List every recording of the day with its size. Copy them to one folder. | One file per 🔴 step, each named as in section 1. | S4 |
| REC-2 | owner | Open MEA-5, MEA-6 and MAC-5 in the app's replay mode. | The replay plays; the locked weights match those seen live. | S4 |
| REC-3 | thread | Pick the useful recordings for golden traces: gzipped, ≤ 5 MB each, pseudonymous (`owner`, `volunteer-N`). Ask the owner which ones may be committed. | A list for #33, with the owner's consent written down. | S4 |
| REL-1 | owner | On each computer, download the installer from the GitHub Release page (or the release-PR build used today) and check it is the one installed. | The download works on both computers; the files match the release list of #26. | S5 (final check when v0.1.0 ships, #36) |
| REL-2 | thread | Check the latest CI run on `dev`: every check green, line coverage ≥ 90 % on the core packages. | Link to the run and the coverage figures. | S6 |

---

## 10. Filing the results

1. **During the day**, the thread fills a results sheet: one row per step (template below). Absolute weights stay in the owner's private copy.
2. **At the end**, the thread runs **`/hw-report`** with the notes and the recordings. It:
   - maps each result to its step;
   - opens or updates one issue per failure or surprise;
   - updates the dossier for every confirmed or corrected fact (`research/<n>-prt-hardware-results`, #35);
   - opens the golden-traces PR (`test/<n>-golden-traces`, #33);
   - comments the S1–S6 status on #32.
3. **Anyone else** who tests on a real board files a report with the **hardware-report form** (New issue → "Hardware test report") and gives the step IDs.

Results sheet template:

```markdown
| Step | OS | Path | Result | Evidence (recording, screenshot, log) | Notes |
|---|---|---|---|---|---|
| LNK-1 | win | link | pass | screenshot-lnk1.png | firmware 0.1.0 |
```

**Reporting mode and raw values (MEA-9).** PRT-08/09 need the app to switch between `0x32` and `0x34` and to show, or record, the status, battery and temperature bytes. The recordings hold the raw reports, so values can be read afterwards; the mode switch itself must exist on the day. It is tracked in #44 (diagnostics view).

---

## 11. Traceability

### Success criteria → steps

| Criterion | Steps |
|---|---|
| S1 Link on Windows and macOS, weight within ±1.0 kg | LNK-1…LNK-7, MEA-5, MAC-1…MAC-5 (MEA-4 is supporting evidence) |
| S2 Windows Bluetooth direct works or failure documented | WBT-1…WBT-8 |
| S3 macOS spike outcome documented | MBT-1…MBT-8 |
| S4 Recordings, replay, golden traces | every 🔴 step, REC-1…REC-3 |
| S5 Installers on a GitHub Release | SET-3, REL-1 |
| S6 CI green, coverage ≥ 90 % | REL-2 |

### Protocol facts → steps

Confidence as in the dossier (`docs/protocol/README.md`). Every fact marked `verify` or `research` has at least one step. The other facts are checked too, because the steps cost nothing extra.

| Fact | Confidence (dossier) | Steps |
|---|---|---|
| PRT-01 Board identity | confirmed | LNK-4, LNK-16 |
| PRT-02 Bluetooth name | confirmed | LNK-2, LNK-12, WBT-1, MBT-3 |
| PRT-03 HID IDs | probable | WBT-3, LNK-S2 |
| PRT-04 Extension ID | confirmed | LNK-4, LNK-19 |
| PRT-05 Calibration block | confirmed | LNK-4, LNK-20, WBT-4, MBT-6 |
| PRT-06 Weight conversion | confirmed | MEA-1, MEA-4 |
| PRT-07 Sensor data | confirmed | LNK-7, MEA-2 |
| PRT-08 Temperature and battery bytes | **verify**, single-source | MEA-9 |
| PRT-09 Reporting mode | probable | LNK-S2, LNK-13, MEA-9 |
| PRT-10 Power LED | confirmed | LNK-5, LNK-13, LNK-17 |
| PRT-11 Front button | confirmed | LNK-6 |
| PRT-12 Linux driver behaviour | confirmed | — (third-party behaviour, not a board fact) |
| PRT-13 Bluepad32 support | confirmed | — (not a board fact; the Link stack is checked by LNK-S1…LNK-S4) |
| PRT-14 Pairing PIN | **verify**, single-source | LNK-S1, LNK-S4, LNK-3, LNK-10, LNK-12, LNK-15, MAC-3, WBT-2, MBT-4 |
| PRT-15 Timing | confirmed; clusters probable, single-source | LNK-S3, LNK-14, MEA-6, MAC-6, WBT-5 |
| PRT-16 Accuracy | confirmed | MEA-3, MEA-4 |
| PRT-17 Sensor spacing and orientation | **verify** | MEA-2, MEA-3 |
| PRT-18 Maximum rated load | **research**, single-source | MEA-10 |
| PRT-19 Temperature compensation | **research**, single-source | MEA-9, LNK-21 |
| PRT-20 Battery level mapping | **research**, single-source | MEA-9, LNK-16 |
| PRT-21 HID transport framing | confirmed | LNK-S2, LNK-13, MBT-5 |
| PRT-22 Output report first byte | confirmed; ack request probable | LNK-17 |
| PRT-23 Reporting mode report `0x12` | confirmed; rate **verify** | LNK-18 |
| PRT-24 Status request | confirmed | LNK-16, MBT-5b |
| PRT-25 Write report `0x16` | confirmed | LNK-19 |
| PRT-26 Status report `0x20` | confirmed; values **verify** | LNK-16, MEA-9 |
| PRT-27 Read report `0x17` | confirmed | LNK-19 |
| PRT-28 Read data `0x21`, error codes | confirmed | LNK-19 |
| PRT-29 Acknowledge `0x22` | confirmed; codes **research** | LNK-17, LNK-19, MBT-6 |
| PRT-30 Data reports `0x32`, `0x34` | confirmed | MEA-9 |
| PRT-31 Core buttons field | confirmed | LNK-6 |
| PRT-32 Extension init | confirmed | LNK-19 |
| PRT-33 16-byte read chunks | confirmed; data suspension **verify** | LNK-20 |
| PRT-34 Calibration header, CRC, `Tref` | probable, single-source | LNK-21 |
| PRT-35 Address spaces | probable, single-source | LNK-19 |
| PRT-36 Response timing | **research**, single-source | LNK-20 |
| PRT-37 Idle power-off | **research**, single-source | LNK-22 |
| PRT-38 Wii init, `0xA400F1` writes | **research**, single-source | LNK-23 (only if a sensor stays constant) |

**Keeping this table current.** The dossier (`docs/protocol/`, #5) is the source of truth. Any fact it marks `verify` or `research` must have a row here and at least one step. The thread that adds or re-rates a fact updates this table in the same PR.

### Steps merged from the connection issues

The Link, Windows and macOS issues each ask for J+21 steps. They live in this plan so that the day has one script. The owning threads refine their part here, keeping the step IDs.

| Issue | Asks for | Steps here | Owner |
|---|---|---|---|
| #11 Link stack spike | pairing, report rate, reconnection (ADR-002) | LNK-S1…LNK-S4, LNK-3, MEA-6 | T3 Link |
| #13 Link firmware | flashing, handshake, pairing, live reports, reconnection | SET-1, LNK-11…LNK-15, LNK-1…LNK-10, MAC-3 | T3 Link |
| #15 Link transports | manual steps, CP210x and CH340 drivers on Windows and macOS | SET-2, LNK-9, MAC-1, MAC-7 | T3 Link |
| #17 Web flasher | flashing from Chrome/Edge | SET-1 | T3 Link |
| #18 Windows Bluetooth | manual steps, which logs to collect | WBT-1…WBT-8 | T4 Windows Bluetooth |
| #19 macOS spike | test steps for the M2 Pro Mac | MBT-1…MBT-8 | T5 macOS spike |
| #5, #49 Protocol dossier | "verify on hardware" list, PRT-17 measurement, protocol probes | MEA-2, MEA-3, MEA-9, MEA-10, LNK-16…LNK-23, table above | T2 Protocol |

---

## 12. Safety and care

- Use the board on a hard, level, dry floor. No wet feet, no jumping.
- Never exceed the rated load on the label (MEA-10).
- Only an original ESP32 for the Link; do not flash other boards with the Link firmware.
- Remove the board from the OS Bluetooth lists after WBT and MBT, so that it does not connect to the wrong host.
- Measurements are indicative (research-grade sensor, PRT-16) and serve to test the software, not to assess anyone's health.

> BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.
