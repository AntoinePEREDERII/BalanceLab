# ADR-007: `.blrec` marks interruptions and can start mid-session

- **Status:** accepted when merged
- **Date:** 2026-12-24
- **Issue:** #25
- **Spec:** §6.8 (`.blrec` v1), §11 (connection lost, storage failure)

## Context

1. Spec §11 asks to mark a recording `interrupted` when the connection is lost, but `.blrec` v1 has no field for it. A silence in the reports is not enough: a recording stopped while the board is away simply ends.
2. A person presses Record while the board is already streaming. Such a file has no handshake, so a normal session cannot start on it: its requests get no answer.

## Decision

1. **New optional header field `interrupted`** (boolean). Writers set it to `true` when the connection was lost during the recording, and leave it out otherwise. Readers treat a missing field as `false`. This follows ADR-003, point 3: v1 may gain optional fields, and older readers ignore them.
2. **A recording may start at any time.** Its `calibration` field is then required for a full replay. The first record is the last status report received before the start, when there is one, because it holds the low-battery flag (PRT-26). Its bytes are real, and its time is raised to the start of the recording.
3. **Playback without a handshake.** `BoardSession` gets the option `playback: { calibration }`. It streams at once with that calibration, sends nothing, treats a silence as a pause, and stops at the end. Files whose `calibration` is `null` still go through the normal handshake.
4. **Timestamps in recordings made by the app:** input times are kept as the source gave them. An output report takes the time of the last input report, because host and Link clocks are unrelated. If the source clock restarts (a Link plugged in again), later times are shifted to continue the timeline.
5. **The board address is not written** by the app. It identifies a device and a replay does not need it.

The `Transport` and `Frame` contracts do not change.

## Exception to invariant 1

Invariant 1 says that the layers above the transport never know which path is used. Decision 3 is a **known, limited exception**: with `playback`, `BoardSession` knows that its source is a recording. It then skips the handshake, reads a silence as a pause, stops at the end instead of reconnecting, and accepts both PRT-09 data modes.

What contains it:

- Only the replay path sets the option (`playbackOf` in `packages/ui/src/connection/connection.ts`, for a `ReplayTransport`). A live transport never gets it.
- The parsing, the calibration maths and the `Frame` output are the same code as for a live board. Signal, clinical features and games still do not know the path.

## Alternative rejected

A replay transport that answers the handshake itself, with reports built from the header's calibration, would keep the session path-blind. It was rejected for two reasons:

- The replay would mix made-up reports with recorded ones, while a `.blrec` replay is meant to deliver only bytes that a board sent.
- It covers only the handshake. A pause would still look like a lost connection, and the end of the file would still start a reconnection, because the `Transport` contract has no way to say "paused" or "finished". Adding one would change the contract for every path.

## Consequences

- A replay gives the same frames as the live session, except for `seq`, which starts at 0 again.
- A replayed recording keeps its `interrupted` flag, so its results are flagged too.
- Files written before this ADR stay valid.
