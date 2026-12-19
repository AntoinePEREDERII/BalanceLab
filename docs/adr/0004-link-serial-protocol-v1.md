# ADR-004: Byte layout of the Link serial protocol v1

- **Status:** accepted when merged
- **Date:** 2026-12-19
- **Issue:** #12
- **Spec:** §7.2 (serial protocol v1); architecture invariant 3 (the Link serial protocol is a contract)
- **Specification:** [`docs/link/serial-protocol.md`](../link/serial-protocol.md)

## Context

Spec §7.2 fixes the outline of the Link serial protocol: 921600 baud, COBS frames separated by `0x00`, the payload `[type u8][len u16 LE][body][crc16-ccitt LE]`, and a table of eleven message types with a one-line description of each body. It leaves open the exact body layouts, the CRC variant, the maximum length, the error handling and the version rules. The codec (#12) and the firmware (#13) cannot be written without them, and the protocol is a contract, so the choices are recorded here.

## Decision

The full layout is in `docs/link/serial-protocol.md`. The choices that go beyond spec §7.2:

1. **CRC variant:** CRC-16/CCITT-FALSE (poly `0x1021`, init `0xFFFF`, no reflection, no final XOR; check `0x29B1`). "CRC-16-CCITT" names several variants; this one is the most common in embedded code and needs no table on the ESP32.
2. **Maximum body:** 1024 bytes. The longest board report is 22 bytes; the limit leaves room for `LOG` text and bounds the receive buffer (1034 encoded bytes).
3. **Integers little-endian, raw reports untouched.** The board's own big-endian data stays inside `report` as sent by the board.
4. **`report` starts at the report ID**, without the `0xA1` / `0xA2` HID transaction header, as the `RawReport` contract (spec §6.3) and PRT-21 require.
5. **Addresses in display order** (`00:1e:35:…` → `00 1e 35 …`), not the reversed order used inside HCI packets.
6. **`SCAN_START` carries a duration**, not an address and pairing mode: a scan has no target. Spec §7.2 lists `SCAN_START` / `CONNECT` / `DISCONNECT` together with "target address, pairing mode"; that applies to `CONNECT` (address and pairing) and `DISCONNECT` (address).
7. **Scan results travel as `LINK_STATE` with state `found`**, address and name. Spec §7.2 has no separate scan-result message, and `LINK_STATE` already reports Bluetooth state changes.
8. **Pairing modes:** `none`, `host-pin`, `board-pin`, both PIN rules selectable because PRT-14 is `verify` (ADR-002).
9. **Error order and kinds** (`cobs`, `too-short`, `too-long`, `length`, `crc`, `unknown-type`, `body`), so both implementations reject a frame for the same reason, as the shared vectors check.
10. **Versioning:** one protocol number; the app accepts only an equal number, and also a minimum firmware version. Older Link → web flasher; newer Link → update the app. Adding a message type is a version change.

## Consequences

- `packages/link-protocol` implements this layout; the firmware (#13) implements the same and passes the same vectors.
- The vectors come from an independent Python implementation (`tools/firmware/gen-link-vectors.py`), so a mistake in one implementation does not hide in the vectors.
- Any later change to these points needs a new ADR and protocol version 2.
