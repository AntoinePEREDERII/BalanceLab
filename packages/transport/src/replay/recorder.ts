/**
 * Records the raw reports that pass through a Transport into a `.blrec`
 * recording (spec §6.8, feature REC-01).
 */
import type { Blrec, BlrecHeader, BlrecRecord } from '../blrec/blrec.ts';
import type { Transport } from '../contract.ts';

export interface RecordOptions extends Pick<
  BlrecHeader,
  'app' | 'device' | 'calibration' | 'startedAt'
> {
  /**
   * Host clock in microseconds, used to stamp output reports. Input reports
   * keep their own `tUs`. When the two clocks disagree, a timestamp that would
   * go backwards is raised to the previous one, so the file stays valid.
   */
  nowUs: () => number;
}

export interface Recording {
  /** Use this wrapper instead of the original transport: its `send` is recorded. */
  transport: Transport;
  /** Stops recording and returns what was recorded. The transport keeps working. */
  stop(): Blrec;
}

export function recordTransport(inner: Transport, options: RecordOptions): Recording {
  const header: BlrecHeader = {
    format: 'blrec',
    version: 1,
    app: options.app,
    transport: inner.kind,
    device: options.device,
    calibration: options.calibration,
    startedAt: options.startedAt,
  };
  const records: BlrecRecord[] = [];
  let recording = true;
  let lastT = 0;

  const add = (t: number, dir: BlrecRecord['dir'], bytes: Uint8Array) => {
    if (!recording) return;
    lastT = Math.max(lastT, Math.round(t));
    records.push({ t: lastT, dir, bytes: bytes.slice() });
  };
  const unsubscribe = inner.onReport((r) => {
    add(r.tUs, 'in', r.bytes);
  });

  const transport: Transport = {
    kind: inner.kind,
    info: inner.info,
    open: (signal) => inner.open(signal),
    close: () => inner.close(),
    send: (bytes) => {
      add(options.nowUs(), 'out', bytes);
      return inner.send(bytes);
    },
    onReport: (listener) => inner.onReport(listener),
    onState: (listener) => inner.onState(listener),
  };

  return {
    transport,
    stop: () => {
      recording = false;
      unsubscribe();
      return { header, records: [...records] };
    },
  };
}
