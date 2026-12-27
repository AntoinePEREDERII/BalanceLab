/**
 * Records part of a running session into a `.blrec` recording (REC-01,
 * spec §6.8, ADR-007). It wraps the transport for the whole session, so a
 * recording can start and stop at any time without touching the connection, even
 * before the transport opens (#126).
 *
 * Input timestamps are what a replay and a timing study depend on, so they are
 * kept. Output reports take the time of the last input report.
 */
import type { Blrec, BlrecHeader, BlrecRecord } from '../blrec/blrec.ts';
import type { RawReport, Transport } from '../contract.ts';

/** PRT-26: the status report carries the low-battery flag. */
const STATUS_REPORT = 0x20;
/** A source clock that goes back further than this has restarted; less is jitter. */
const CLOCK_RESTART_US = 1_000_000;

export interface RecordingInfo {
  app: BlrecHeader['app'];
  /** Bluetooth name of the board (PRT-02). */
  deviceName: string;
  /** Hex of the PRT-05 calibration block, or null when unknown. */
  calibration: string | null;
  /** ISO 8601 date-time. */
  startedAt: string;
}

export interface SessionRecorderOptions {
  /** Host clock in ms. It only bridges a restart of the source clock. */
  nowMs: () => number;
}

export class SessionRecorder {
  /** Give this to the session instead of the original transport. */
  readonly transport: Transport;
  readonly #inner: Transport;
  readonly #nowMs: () => number;
  #header: BlrecHeader | null = null;
  #records: BlrecRecord[] = [];
  /** Last input time as the source gave it, and when the host saw it. */
  #lastInput: { tUs: number; atMs: number } | null = null;
  /** Added to input times after the source clock restarted. */
  #offsetUs = 0;
  /** Last time written, never decreasing. */
  #lastT = 0;
  #status: Uint8Array | null = null;

  constructor(inner: Transport, options: SessionRecorderOptions) {
    this.#inner = inner;
    this.#nowMs = options.nowMs;
    inner.onReport((r) => {
      this.#onInput(r);
    });
    this.transport = {
      kind: inner.kind,
      get info() {
        return inner.info;
      },
      open: (signal) => inner.open(signal),
      close: () => inner.close(),
      send: (bytes) => {
        this.#add(this.#lastT, 'out', bytes);
        return inner.send(bytes);
      },
      onReport: (listener) => inner.onReport(listener),
      onState: (listener) => inner.onState(listener),
    };
  }

  get recording(): boolean {
    return this.#header !== null;
  }

  /** Reports recorded so far. */
  get reportCount(): number {
    return this.#records.length;
  }

  start(info: RecordingInfo): void {
    if (this.#header !== null) throw new Error('already recording');
    this.#header = {
      format: 'blrec',
      version: 1,
      app: info.app,
      transport: this.#inner.kind,
      // The board address identifies a device: it stays out (docs/protocol/blrec.md, Privacy).
      device: { name: info.deviceName },
      calibration: info.calibration,
      startedAt: info.startedAt,
    };
    this.#records = [];
    this.#offsetUs = 0;
    this.#lastT = Math.round(this.#lastInput?.tUs ?? 0);
    if (this.#status !== null) this.#add(this.#lastT, 'in', this.#status);
  }

  /** For a recording that started before the session read the calibration. The first one wins. */
  setCalibration(hex: string): void {
    if (this.#header?.calibration === null) this.#header = { ...this.#header, calibration: hex };
  }

  /** Spec §11: the connection was lost during the recording. */
  markInterrupted(): void {
    if (this.#header !== null) this.#header = { ...this.#header, interrupted: true };
  }

  /** Ends the recording and hands it over. The session goes on. */
  stop(): Blrec {
    if (this.#header === null) throw new Error('not recording');
    // The Link gives its firmware version while the transport opens, so it is read at the end.
    const { firmwareVersion } = this.#inner.info;
    const { device } = this.#header;
    const recording = {
      header: {
        ...this.#header,
        device:
          firmwareVersion === undefined ? device : { ...device, linkFirmware: firmwareVersion },
      },
      records: this.#records,
    };
    this.#header = null;
    this.#records = [];
    return recording;
  }

  #onInput(r: RawReport): void {
    const atMs = this.#nowMs();
    const last = this.#lastInput;
    if (last !== null && r.tUs < last.tUs - CLOCK_RESTART_US) {
      const elapsedUs = Math.max(0, atMs - last.atMs) * 1000;
      this.#offsetUs = this.#lastT + elapsedUs - r.tUs;
    }
    // Requests sent before the first answer have no source clock yet: they take its time.
    if (last === null) for (const record of this.#records) record.t = Math.round(r.tUs);
    this.#lastInput = { tUs: r.tUs, atMs };
    if (r.bytes[0] === STATUS_REPORT) this.#status = r.bytes.slice();
    this.#add(r.tUs + this.#offsetUs, 'in', r.bytes);
  }

  #add(tUs: number, dir: BlrecRecord['dir'], bytes: Uint8Array): void {
    if (this.#header === null) return;
    this.#lastT = Math.max(this.#lastT, Math.round(tUs));
    this.#records.push({ t: this.#lastT, dir, bytes: bytes.slice() });
  }
}
