# ADR-003: `.blrec` v1 field types

- **Status:** accepted when merged
- **Date:** 2026-12-19
- **Issue:** #10
- **Spec:** §6.8 (`.blrec` v1), §6.3 (Transport), §9 level 3 (replay)

## Context

Spec §6.8 names the fields of the `.blrec` v1 header (`format, version, app, transport, device:{name, address?, linkFirmware?}, calibration, startedAt`) and of each record (`t, dir, hex`), but not all their types. The format is a contract (CLAUDE.md, invariant 3), so the reader, the writer and the replay adapter of issue #10 need those types fixed in an ADR.

## Decision

1. **Field types** are those of `docs/protocol/blrec.md` and `docs/protocol/blrec-header.schema.json`:
   - `app` is `{name: string, version: string}`;
   - `transport` is a `TransportKind` of spec §6.3;
   - `calibration` is the 24-byte block at `0xA40024` (PRT-05) as 48 hex digits, or `null` when not read. The raw block, not converted values, so a replay re-runs our own calibration code;
   - `startedAt` is an ISO 8601 date-time string;
   - `t` is a non-negative integer in microseconds and never decreases;
   - `hex` is the report ID plus payload, without the L2CAP transaction header (PRT-21), as in `RawReport.bytes`.
2. **No per-report clock field.** `RawReport.clock` is derived from `transport` on replay (`link-*` → `link`, `bt-hid` → `native`, others → `js`). A mixed-clock recording is not possible with one transport per file.
3. **Forward compatibility:** readers ignore unknown fields, so v1 can gain optional fields. A change of meaning or a new required field needs `version: 2` and a new ADR.
4. **Gzip** is detected from its magic bytes, not from the file name, and uses the standard `CompressionStream`/`DecompressionStream` (browsers and Node.js), so no dependency is added.

## Consequences

- The spec text of §6.8 stays valid; this ADR only narrows it.
- Golden traces (#33) and the fidelity report (#34) can rely on the calibration block being in every header recorded after init.
- Output-report timestamps come from the host clock and may be raised to stay non-decreasing (see `blrec.md`); timing studies use input reports.
