# `.blrec` v1 — recording format

A `.blrec` file records the **raw reports** exchanged with a board, not processed frames, so replaying it exercises the whole stack: driver, signal, features and UI (spec §6.8, §9 level 3). Field types that spec §6.8 leaves open are fixed by [ADR-003](../adr/0003-blrec-v1-field-types.md).

- Code: `packages/transport/src/blrec/` (reader and writer), `packages/transport/src/replay/` (replay adapter and recorder).
- Header schema: [blrec-header.schema.json](blrec-header.schema.json) (JSON Schema 2020-12). A test keeps it in step with the reader.

## Layout

- **Encoding:** UTF-8 JSON Lines, one JSON object per line, `\n` line ends (`\r\n` accepted when reading). Blank lines are ignored.
- **Compression:** optional gzip. Readers detect it from the magic bytes `1F 8B`. Suggested names: `.blrec` and `.blrec.gz`.
- **Line 1, the header:**

  ```json
  {"format":"blrec","version":1,"app":{"name":"BalanceLab","version":"0.1.0"},"transport":"link-serial","device":{"name":"Nintendo RVL-WBC-01","address":"00:11:22:33:44:55","linkFirmware":"1.0.0"},"calibration":"<48 hex digits>","startedAt":"2027-01-06T09:30:00.000Z"}
  ```

  | Field | Type | Meaning |
  |---|---|---|
  | `format` | `"blrec"` | File type marker. |
  | `version` | `1` | Format version. |
  | `app` | `{name, version}` strings | Software that wrote the file. |
  | `transport` | a `TransportKind` (spec §6.3) | Connection path: `sim`, `replay`, `link-serial`, `link-webserial`, `bt-hid`, `webhid`. |
  | `device` | `{name, address?, linkFirmware?}` strings | Board name (PRT-02), its Bluetooth address when known, Link firmware version on the Link paths. |
  | `calibration` | 48 hex digits, or `null` | The 24-byte calibration block at `0xA40024` (PRT-05), as read from the board. `null` when it was not read. |
  | `startedAt` | ISO 8601 date-time | When the recording started. |
  | `interrupted` | boolean, optional | `true` when the connection was lost during the recording ([ADR-007](../adr/0007-blrec-interrupted-and-mid-session-recordings.md)). |

- **Each next line, one report:**

  ```json
  {"t":1012000,"dir":"in","hex":"3400000ab1..."}
  ```

  | Field | Type | Meaning |
  |---|---|---|
  | `t` | integer ≥ 0, microseconds | Timestamp of the report (`RawReport.tUs` for input reports). Never decreases from one line to the next. |
  | `dir` | `"in"` or `"out"` | `in`: board → host (input report). `out`: host → board (output report). |
  | `hex` | non-empty, even-length hex | Report ID then payload, without the `0xA1`/`0xA2` transaction header (PRT-21). Written in lower case; read in either case. |

## Rules for readers

- Unknown fields in the header or in a record are ignored, so v1 can grow optional fields without a new version.
- Errors are typed (`BlrecError.code`) and carry the 1-based line number when they belong to a line:

  | Code | When |
  |---|---|
  | `empty` | No header line. |
  | `not-utf8` | The bytes are not valid UTF-8. |
  | `gzip-failed` | The gzip stream is corrupt or truncated. |
  | `not-json` | A line is not valid JSON. |
  | `not-blrec` | The first line has no `"format":"blrec"`. |
  | `unsupported-version` | `version` is a number other than 1 (for example a file from a newer app). |
  | `invalid-header` | A header field is missing or has the wrong type. |
  | `invalid-record` | A record field is missing or has the wrong type. |
  | `time-goes-backwards` | A `t` is smaller than the one before. |

## Timestamps and clocks

- `t` keeps the clock of the source: the Link clock on `link-*` paths, the native layer on `bt-hid`, the JavaScript clock otherwise. v1 has no per-report clock field; the replay adapter derives `RawReport.clock` from `transport` (`link-*` → `link`, `bt-hid` → `native`, others → `js`).
- `SessionRecorder`, used by the app, never changes the timing of input reports because of the host clock: an output report takes the time of the last input report, or of the first one when nothing was received yet. If the source clock restarts, later times are shifted to continue the timeline (ADR-007).
- When the board never answers, the file holds output reports only, all with `t` = 0: no source clock was ever known, so that 0 is not a measured time.
- **Timing studies (PRT-15) must skip a leading status report (`0x20`)** in a recording made by the app. It was received before the recording started, and its time is raised to the start, so it is not a real arrival time (ADR-007, decision 2).
- `recordTransport`, used in tests, stamps output reports with the host clock. When host and board clocks disagree, a timestamp that would go backwards is raised to the previous one, so the file stays valid. Timing analysis should use the input reports.

## Replay

`ReplayTransport` (kind `replay`) plays the **input** reports at real time (`speed: 1`), accelerated (`speed: 10`) or as fast as possible (`speed: Infinity`). Each report is delivered at `(t − t_first) / speed` after `open`, with its recorded `t`. After the last report the state becomes `disconnected`. Output reports the host sends during a replay are kept in `sent` and not answered. Playback can be paused and resumed, and its speed can change at any time.

A recording made while the board was streaming has no handshake. `BoardSession` plays it with the option `playback: { calibration }`, taken from the header (ADR-007).

A recording that starts before the connection opens holds the handshake too. When it has a calibration it is played the same way, and the handshake reports give no frames. A connection that failed before the calibration was read has `"calibration":null`; it is meant to be read, not measured.

## Privacy

Recordings contain raw sensor data only: no name, no patient identifier. Golden traces committed as fixtures follow `.claude/rules/medical-and-trademark.md` (synthetic, or consented and pseudonymous). A Bluetooth address is a device identifier; strip it (omit `device.address`) from recordings that leave the owner's machine.
