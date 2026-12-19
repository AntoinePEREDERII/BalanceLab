# Reports: output, status, memory access and data

Sources: see [sources.md](sources.md). Byte layouts below give the report ID first, then the payload, **without** the `0xA1`/`0xA2` transaction header (PRT-21). Multi-byte fields are big-endian unless stated.

## Output reports (host → board)

### PRT-22 — Common first payload byte of output reports
- **Value:** In every output report, bit `0x01` of the first payload byte is the rumble bit. Bit `0x04` is the "enable" flag in reports `0x12`/`0x13`/`0x14`/`0x19`/`0x1A`, and the "control registers" address-space flag in `0x16`/`0x17` (PRT-25, PRT-27). Bit `0x02` asks for an acknowledgement report `0x22` (PRT-29).
- **Sources:**
  1. S2, sections "Output Report common information", "Rumble", "0x22".
  2. S4, `hid-wiimote-core.c`: every request builder copies the current rumble state into bit 0 of the first payload byte, and sets `0x04` for register access.
- **Confidence:** confirmed (rumble and `0x04`); probable (`0x02` ack request, single-source S2)
- **Verification:** conformance tests `prt22_rumble_bit_ignored` (the virtual board accepts the bit on any output report and changes nothing else) and `prt22_ack_request_bit`; J+21 step "Output reports" (send `0x11` with bit `0x02` and log the `0x22`).
- **Notes:** The board has **no rumble motor** (S1, "Feedback Features"). The driver always sends the bit as 0. Report `0x10` (rumble) is therefore never sent.

### PRT-10 — Power LED (report `0x11`)
- **Value:** `11 LL`. The high nibble of `LL` drives the four Wii Remote player LEDs: `0x10` LED 1 … `0x80` LED 4. The board has a single LED, driven by the LED 1 bit `0x10`. Example: `11 10` turns it on, `11 00` off.
- **Sources:**
  1. S1, "Feedback Features" (single LED, controlled like player LED 1).
  2. S2, "Player LEDs" (bit layout).
  3. S4: the kernel exposes only LED 1 on the board and encodes it as `0x10`.
- **Confidence:** confirmed
- **Verification:** conformance test `prt10_led_bit` (the virtual board's LED state follows bit `0x10`; bits `0x20`–`0x80` are stored and ignored); J+21 step "Output reports" (LED visibly toggles).
- **Notes:** Setting bit `0x01` together with the LED would request rumble (PRT-22).

### PRT-23 — Data reporting mode (report `0x12`)
- **Value:** `12 TT MM`. `MM` is the input report ID that data will arrive on (`0x30`–`0x3F`). Bit `0x04` of `TT` asks for **continuous** reporting; without it the device sends a data report only when the data changes. After power-up the mode is `0x30`. After an extension connect/disconnect event the device stops data reporting until the host sends `0x12` again.
- **Sources:**
  1. S2, "Data Reporting".
  2. S4: the kernel sends `12 00 MM` (no continuous flag), chooses `0x34` for the board, and re-sends `0x12` after every status report.
- **Confidence:** confirmed (layout); verify (whether the board streams at a steady rate without the continuous flag)
- **Verification:** conformance test `prt23_reporting_mode` (mode change, continuous flag, mode reset after an extension event); J+21 step "Reporting mode" (record with `TT = 0x00` and `TT = 0x04`, compare rates).
- **Notes:** The sensors are noisy, so "only on change" probably streams continuously anyway. That is a guess until J+21: keep the flag configurable, default `0x04`.

### PRT-24 — Status request (report `0x15`)
- **Value:** `15 00`. Any payload requests a status report `0x20` (PRT-26). Sending it with the rumble bit clear also stops rumble.
- **Sources:**
  1. S2, "0x20: Status".
  2. S4, status request builder (`15` plus the rumble bit) and battery read path.
- **Confidence:** confirmed
- **Verification:** conformance test `prt24_status_request_answers_0x20`; J+21 step "Status".

### PRT-25 — Write memory or registers (report `0x16`)
- **Value:** `16 MM AA AA AA SS D0 … D15` (22 bytes with the ID). `MM` bit `0x04` selects the control registers (clear = EEPROM). `AA AA AA` is the 24-bit address, `SS` the byte count (1–16), followed by 16 data bytes, zero-padded. The device answers with an acknowledgement `0x22` whose `RR` is `0x16` (PRT-29).
- **Sources:**
  1. S2, "Reading and Writing".
  2. S4: the kernel builds the same layout, rejects sizes 0 and above 16, and waits for the `0x22` reply to complete a write.
- **Confidence:** confirmed
- **Verification:** conformance test `prt25_write_register` (layout, size limit, `0x22` reply); J+21 step "Init transcript".
- **Notes:** Forgetting bit `0x04` writes EEPROM instead of registers.

### PRT-27 — Read memory or registers (report `0x17`)
- **Value:** `17 MM AA AA AA SS SS`. Same `MM` and address as PRT-25; `SS SS` is a 16-bit big-endian byte count. Bit `0x08` of `MM` also selects registers, but setting both `0x04` and `0x08` gives errors.
- **Sources:**
  1. S2, "Reading and Writing".
  2. S4, read request builder (same layout, size must be non-zero).
  3. S7, reads issued with the same layout.
- **Confidence:** confirmed
- **Verification:** conformance test `prt27_read_register_request`; J+21 step "Init transcript".
- **Notes:** The answer comes as one or more `0x21` reports (PRT-28, PRT-33).

## Input reports (board → host)

### PRT-26 — Status report (`0x20`)
- **Value:** `20 BB BB LF 00 00 VV` (7 bytes with the ID). `BB BB` = core buttons (PRT-31). `LF` flags: `0x01` battery nearly empty, `0x02` extension connected, `0x04` speaker enabled, `0x08` IR enabled, `0x10`–`0x80` LEDs 1–4. `VV` = battery level. Sent on request (`0x15`) and **unsolicited** when an extension is connected or disconnected; after an unsolicited status the host must send `0x12` again (PRT-23).
- **Sources:**
  1. S2, "0x20: Status".
  2. S4: the kernel reads the extension flag from bit `0x02` of the third payload byte and the battery from the sixth, and re-sends the reporting mode after every status report.
- **Confidence:** confirmed (layout); verify (the values the board puts in `VV` and whether it ever sends an unsolicited `0x20`, since its extension cannot be unplugged)
- **Verification:** conformance test `prt26_status_layout` (extension flag set, LED bits mirror the last `0x11`); J+21 step "Status" (log `VV` and `LF` with fresh and with weak batteries).
- **Notes:** The board has two battery values: `VV` here and extension byte 10 (PRT-08). Their relation is PRT-20.

### PRT-28 — Read data (`0x21`) and its error codes
- **Value:** `21 BB BB SE AA AA D0 … D15` (22 bytes with the ID). `S` (high nibble of `SE`) = number of data bytes − 1; `E` (low nibble) = error. `AA AA` = low 16 bits of the address of the first data byte. Data is zero-padded to 16 bytes. Error codes: `0` OK, `7` read from a write-only register or from hardware that is absent (IR, speaker, missing extension), `8` read from a nonexistent address.
- **Sources:**
  1. S2, "0x21: Read Memory Data" and "Reading and Writing".
  2. S1, "EEPROM Memory" and "Control Registers" (error 8 out of EEPROM bounds, error 7 for IR and speaker on the board).
  3. S4 and S7: both decode size as high nibble + 1, error as low nibble, address from the next two bytes, and treat a non-zero error as a failed read.
- **Confidence:** confirmed (layout, codes 0/7/8)
- **Verification:** conformance tests `prt28_read_data_layout` and `prt28_error_codes` (error 7 on `0xB00000`, error 8 past EEPROM `0x16FF`); J+21 step "Init transcript".
- **Notes:** Other error values are unknown: log them, never crash.

### PRT-29 — Acknowledge / function result (`0x22`)
- **Value:** `22 BB BB RR EE`. `RR` = the output report ID being acknowledged; `EE` = result, `0x00` success. Sent when an output report had bit `0x02` set (PRT-22), and in answer to every write `0x16`.
- **Sources:**
  1. S2, "0x22: Acknowledge output report".
  2. S4: the kernel matches `RR` against its pending command and treats a non-zero `EE` as an I/O error; it relies on the `0x22` reply to complete writes it sent without bit `0x02`.
- **Confidence:** confirmed (layout and `00` success); research (meaning of the non-zero codes)
- **Verification:** conformance test `prt29_ack_layout`; J+21 step "Output reports" (log every `0x22` and its `EE`).
- **Notes:** S2 lists `03` error, and `04`, `05`, `07` (no extension), `08` with uncertain meanings. Treat any non-zero `EE` as a failure and keep the code in diagnostics.

### PRT-30 — Data reports `0x32` and `0x34`
- **Value:**
  - `0x32`: `32 BB BB E0 … E7` (11 bytes with the ID) = core buttons + 8 extension bytes.
  - `0x34`: `34 BB BB E0 … E18` (22 bytes with the ID) = core buttons + 19 extension bytes.
  - For the board, extension bytes 0–10 carry the board data (PRT-07, PRT-08); the remaining streamed bytes are `0x00`.
- **Sources:**
  1. S2, "0x32" and "0x34".
  2. S1, "Data Reporting" and "Data Format" (11 board bytes, unused streamable bytes are zero).
  3. S4: handlers for `0x32` (10-byte payload) and `0x34` (21-byte payload), both passing the extension bytes from payload offset 2.
- **Confidence:** confirmed
- **Verification:** conformance test `prt30_data_report_layouts`; J+21 step "Reporting mode" (capture both).
- **Notes:** The other Wii Remote modes (`0x30`, `0x31`, `0x33`, `0x35`–`0x3F`) exist; the driver only needs `0x32`/`0x34`. The simulator answers any `0x3x` mode request but only has to produce these two plus `0x30` (buttons only, the power-up default).

### PRT-31 — Core buttons field
- **Value:** Two bytes at the start of every input report except `0x3D`. Read as a big-endian 16-bit mask, the Wii Remote buttons are: `0x0001` 2, `0x0002` 1, `0x0004` B, `0x0008` A, `0x0010` −, `0x0080` Home, `0x0100` left, `0x0200` right, `0x0400` down, `0x0800` up, `0x1000` +. Bits `0x6060` carry other data (accelerometer LSBs) in some modes.
- **Sources:**
  1. S2, "Core Buttons" and "Input Report common information".
  2. S4: the kernel reads the buttons from the first two payload bytes of every report.
- **Confidence:** confirmed
- **Verification:** conformance test `prt31_buttons_field_position`; J+21 step "Button".
- **Notes:** On the board every bit except A (PRT-11) is expected to stay 0; decode only A and log anything else.

### PRT-11 — Front button
- **Value:** The board's single button is reported as Wii Remote button **A**: bit `0x08` of the second buttons byte (mask `0x0008` read big-endian).
- **Sources:**
  1. S1, "Input Features".
  2. S4: the board module maps bit `0x08` of the second key byte to its button.
- **Confidence:** confirmed (bit); verify (which physical button: S1 says the board has only one, which is the front power button)
- **Verification:** conformance test `prt11_button_a_bit`; J+21 step "Button" (short press while streaming: check the bit; then note whether a long press powers the board off or disconnects it, and with which reason).
