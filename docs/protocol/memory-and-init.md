# Memory map, extension initialisation and calibration

Sources: see [sources.md](sources.md). Register addresses are 24-bit and use the "control registers" space (bit `0x04`, PRT-22).

### PRT-35 — Address spaces on the board
- **Value:**
  - **EEPROM:** `0x0000`–`0x16FF` (0x1700 bytes) readable and writable, initially all zero, not used by known games. The top address byte is ignored, so it is mirrored every `0x10000`. Out-of-range access gives error 8 (PRT-28).
  - **Extension registers:** `0xA40000`–`0xA400FF`, mirrored up to `0xA4FFFF` (and at `0xA5xxxx`). These are the only registers the board uses.
  - **IR camera** (`0xB00000`…) and **speaker** (`0xA20000`…): absent; reads give error 7.
- **Sources:**
  1. S1, "EEPROM Memory" and "Control Registers".
  2. S2, "EEPROM Memory" and "Control Registers" (same sizes and mirroring for the Wii Remote); S3, "Registers / Initialization" (extension block of 0x100 bytes, mirrored).
- **Confidence:** probable — **single-source** (board-specific behaviour is from S1 only; S2/S3 describe the Wii Remote)
- **Verification:** conformance test `prt35_address_spaces` (mirroring, error 7 and 8); J+21 step "Init transcript" (one read in each space).
- **Notes:** The driver never writes EEPROM.

### PRT-04 — Extension ID
- **Value:** 6 bytes at `0xA400FA`: `00 00 A4 20 04 02`. The last two bytes (`04 02`) identify the Balance Board. Read it after initialising the extension (PRT-32), which makes it unencrypted.
- **Sources:**
  1. S3, "Identification" table (Wii Balance Board: `0000 A420 0402`, unencrypted).
  2. S1, "Identification" (two-byte read at `0xA400FE` returns `0x0402`).
  3. S4: the kernel reads 6 bytes at `0xA400FA` and recognises the board from bytes 4–5 = `04 02`.
  4. S7: the same 6-byte read, with the full value `00 00 a4 20 04 02` in a comment.
- **Confidence:** confirmed
- **Verification:** conformance test `prt04_extension_id`; J+21 step "Init transcript".
- **Notes:** Match on bytes 4–5 (as S4 does), log the other four. All `FF` means no extension or a failed init.

### PRT-32 — Extension initialisation sequence (host side)
- **Value:**
  1. Write `0x55` to `0xA400F0`.
  2. Write `0x00` to `0xA400FB`.
  3. Read 6 bytes at `0xA400FA` (PRT-04).
  4. Read the calibration block (PRT-05, PRT-34).
  5. Set the reporting mode (PRT-23, PRT-09).

  After steps 1–2 no encryption is used, and the board never needs decryption of data or registers.
- **Sources:**
  1. S3, "Identification — The New Way".
  2. S1, "Registers / Initialization" (no encryption on the board).
  3. S4, extension init (same two writes) followed by the 6-byte ID read; then the board module reads the calibration.
  4. S7, the same two writes, ID read, calibration read, then report-mode request.
- **Confidence:** confirmed
- **Verification:** conformance test `prt32_extension_init_sequence` (the virtual board reports the extension ID only after the two writes; the device driver test replays the whole sequence); J+21 step "Init transcript" (record it with the Link or hidapi).
- **Notes:** The kernel starts by requesting a status report (PRT-24) and initialises the extension only if the status flag says one is connected. See PRT-38 for the longer sequence the Wii console itself sends.

### PRT-38 — Wii console init sequence and the `0xA400F1` writes
- **Value:** A bus snoop of a Wii console initialising a board showed, besides the PRT-32 writes, an encryption-key write and several single-byte writes of `0xAA` to `0xA400F1`, interleaved with calibration reads at `0x20`, `0x24`, `0x30`, `0x34`, `0x3C`, `0x60`. The author reports that replaying it from a PC (without the encryption step) fixed boards on which one or more sensors stayed dead. The purpose of `0xF1` is unknown.
- **Sources:**
  1. S1, "Wii Initialisation Sequence".
- **Confidence:** research — **single-source**
- **Verification:** the simulator accepts and ignores writes to `0xA400F1` (test `prt38_f1_writes_accepted`); J+21 step "Dead sensor" (only if a sensor reads constant: try the extra writes and record the result).
- **Notes:** Not part of the default init. Keep it behind an option of the device driver.

### PRT-05 — Calibration block
- **Value:** 24 bytes at `0xA40024`: the 0 kg values of the four sensors, then the 17 kg values, then the 34 kg values. Each value is u16 **big-endian**, sensor order **TR, BR, TL, BL**.

  | Address | Content |
  |---|---|
  | `0xA40024`–`0xA4002B` | 0 kg: TR, BR, TL, BL |
  | `0xA4002C`–`0xA40033` | 17 kg: TR, BR, TL, BL |
  | `0xA40034`–`0xA4003B` | 34 kg: TR, BR, TL, BL |
- **Sources:**
  1. S1, "Calibration Data".
  2. S4: the kernel reads it as two 12-byte reads at `0xA40024` and `0xA40030`; S5 documents the same order for `bboard_calib`.
  3. S7: Bluepad32 reads 16 bytes at `0xA40024` then 8 at `0xA40034`, same order.
- **Confidence:** confirmed
- **Verification:** conformance test `prt05_calibration_layout`; J+21 step "Calibration" (read the real block; compare with the kernel's `bboard_calib` on Linux if available).
- **Notes:** For each sensor, 0 kg < 17 kg < 34 kg is expected. A block that breaks this is flagged as bad calibration (spec §9 fault).

### PRT-34 — Calibration header, checksum and reference temperature
- **Value:**
  - `0xA40020`: unknown, seen as `0x01` (S1 also shows other values in sample dumps).
  - `0xA40021`: reference battery level, seen as `0x69` on every sample.
  - `0xA40022`–`0xA40023`: `0x00`.
  - `0xA4003C`–`0xA4003F`: checksum, u32 big-endian: standard CRC-32 (reflected polynomial `0xEDB88320`, the zlib/IEEE CRC) of 28 bytes taken in this order: `0xA40024`–`0xA4003B`, then `0xA40020`–`0xA40021`, then `0xA40060`–`0xA40061`.
  - `0xA40060`: reference temperature (PRT-19); `0xA40061`: unknown, seen as `0x01`.
  - Other bytes from `0xA40050` to `0xA4006F` read 0.
- **Sources:**
  1. S1, "Calibration Data" (layout, CRC description, sample dumps from several boards).
- **Confidence:** probable — **single-source**. Consistency check done by T2: standard CRC-32 over the documented 28 bytes reproduces the documented checksum for the three S1 sample dumps whose bytes `0x60`–`0x61` were read directly (US board and two Japanese boards).
- **Verification:** conformance test `prt34_calibration_checksum` (the simulator writes a valid CRC for its synthetic profile; the codec validates it; a corrupted block is detected); J+21 step "Calibration" (read `0xA40020`–`0xA4003F` and `0xA40060`–`0xA40061`, check the CRC).
- **Notes:** A bad CRC is a warning, not a fatal error, until J+21 confirms the algorithm on our board. The sample dumps in S1 are not copied into fixtures: the simulator uses its own synthetic profiles.

### PRT-33 — Memory reads in 16-byte chunks
- **Value:** A read of N bytes is answered by ⌈N/16⌉ `0x21` reports. Each carries up to 16 bytes; all but the last carry 16, and the address field grows by 16 from one report to the next. While a read is in progress, other input reporting is suspended (buttons may still arrive).
- **Sources:**
  1. S2, "0x21: Read Memory Data" and "Reading and Writing".
  2. S4 and S7 split their calibration reads into ≤ 16-byte requests (2 × 12 and 16 + 8) and take the size from each `0x21`.
- **Confidence:** confirmed (chunking); verify (suspension of data reports during a read)
- **Verification:** conformance test `prt33_read_chunking` (a 24-byte read gives a 16-byte then an 8-byte report, addresses `0x0024` and `0x0034`); J+21 step "Init transcript" (one 24-byte read while streaming; log interleaving).
- **Notes:** The driver should still accept a data report arriving between two `0x21` chunks.
