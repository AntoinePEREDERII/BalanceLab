import { describe, expect, it } from 'vitest';
import { parseBlrec, serializeBlrec } from '../blrec/blrec.ts';
import type { RawReport, Transport, TransportInfo } from '../contract.ts';
import { SessionRecorder, type RecordingInfo } from './session-recorder.ts';

/** A transport driven by hand. Every report is synthetic. */
class ManualTransport implements Transport {
  readonly kind = 'link-serial' as const;
  info: TransportInfo = { adapter: 'Test link', firmwareVersion: '1.0.0', boardAddress: 'secret' };
  readonly sent: number[][] = [];
  #reports = new Set<(r: RawReport) => void>();
  open = () => Promise.resolve();
  close = () => Promise.resolve();
  send(bytes: Uint8Array) {
    this.sent.push([...bytes]);
    return Promise.resolve();
  }
  onReport(l: (r: RawReport) => void) {
    this.#reports.add(l);
    return () => this.#reports.delete(l);
  }
  onState(): () => void {
    return () => undefined;
  }
  emit(tUs: number, ...bytes: number[]) {
    for (const l of this.#reports) l({ bytes: Uint8Array.of(...bytes), tUs, clock: 'link' });
  }
}

const INFO: RecordingInfo = {
  app: { name: 'BalanceLab', version: 'test' },
  deviceName: 'Nintendo RVL-WBC-01',
  calibration: null,
  startedAt: '2026-12-24T00:00:00.000Z',
};
const STATUS = [0x20, 0, 0, 0x03, 0, 0, 0x60];

function rig() {
  const inner = new ManualTransport();
  const clock = { ms: 0 };
  const recorder = new SessionRecorder(inner, { nowMs: () => clock.ms });
  return { inner, clock, recorder };
}
const lines = (r: SessionRecorder) =>
  r.stop().records.map((x) => [x.t, x.dir, ...x.bytes] as const);

describe('SessionRecorder (REC-01)', () => {
  it('records only between start and stop, and forwards everything', async () => {
    const { inner, recorder } = rig();
    const seen: number[] = [];
    recorder.transport.onReport((r) => seen.push(r.tUs));
    inner.emit(10, 0x34, 1);
    recorder.start(INFO);
    expect(recorder.recording).toBe(true);
    inner.emit(20, 0x34, 2);
    await recorder.transport.send(Uint8Array.of(0x15, 0));
    inner.emit(30, 0x34, 3);
    expect(recorder.reportCount).toBe(3);
    expect(lines(recorder)).toEqual([
      [20, 'in', 0x34, 2],
      [20, 'out', 0x15, 0],
      [30, 'in', 0x34, 3],
    ]);
    expect(recorder.recording).toBe(false);
    inner.emit(40, 0x34, 4);
    expect(seen).toEqual([10, 20, 30, 40]);
    expect(inner.sent).toEqual([[0x15, 0]]);
  });

  it('starts with the last status report, so a replay knows the battery flag', () => {
    const { inner, recorder } = rig();
    inner.emit(5, ...STATUS);
    inner.emit(10, 0x34, 1);
    recorder.start(INFO);
    inner.emit(20, 0x34, 2);
    // Its bytes are real; its time is raised to the start of the recording.
    expect(lines(recorder)).toEqual([
      [10, 'in', ...STATUS],
      [20, 'in', 0x34, 2],
    ]);
  });

  it('writes the metadata, without the board address, and the interrupted mark', () => {
    const { recorder } = rig();
    recorder.start({ ...INFO, calibration: 'ab'.repeat(24) });
    recorder.markInterrupted();
    const { header } = recorder.stop();
    expect(header).toEqual({
      format: 'blrec',
      version: 1,
      app: INFO.app,
      transport: 'link-serial',
      device: { name: INFO.deviceName, linkFirmware: '1.0.0' },
      calibration: 'ab'.repeat(24),
      startedAt: INFO.startedAt,
      interrupted: true,
    });
    recorder.start(INFO); // the mark belongs to one recording
    expect(recorder.stop().header.interrupted).toBeUndefined();
  });

  it('never changes an input timestamp because of the host clock', async () => {
    const { inner, clock, recorder } = rig();
    recorder.start(INFO);
    clock.ms = 1_000_000; // host clock far ahead of the Link clock
    inner.emit(100, 0x34, 1);
    await recorder.transport.send(Uint8Array.of(0x15, 0));
    inner.emit(200, 0x34, 2);
    expect(lines(recorder).map(([t]) => t)).toEqual([100, 100, 200]);
  });

  it('keeps the timeline going when the source clock restarts (a Link plugged in again)', () => {
    const { inner, clock, recorder } = rig();
    recorder.start(INFO);
    clock.ms = 1000;
    inner.emit(60_000_000, 0x34, 1);
    clock.ms = 4000; // 3 s later on the host
    inner.emit(500, 0x34, 2);
    inner.emit(10_500, 0x34, 3);
    const recording = recorder.stop();
    expect(recording.records.map((r) => r.t)).toEqual([60_000_000, 63_000_000, 63_010_000]);
    expect(serializeBlrec(recording).ok).toBe(true);
  });

  it('raises a slightly late timestamp, without shifting the ones after it', () => {
    const { inner, recorder } = rig();
    recorder.start(INFO);
    inner.emit(1000, 0x34, 1);
    inner.emit(990, 0x34, 2);
    inner.emit(2000, 0x34, 3);
    expect(recorder.stop().records.map((r) => r.t)).toEqual([1000, 1000, 2000]);
  });

  it('refuses a second start, so a recording cannot be overwritten', () => {
    const { recorder } = rig();
    expect(() => recorder.stop()).toThrow('not recording');
    recorder.start(INFO);
    expect(() => {
      recorder.start(INFO);
    }).toThrow('already recording');
  });
});

describe('the interrupted field of .blrec v1 (ADR-007)', () => {
  const header = (extra: object) =>
    JSON.stringify({
      format: 'blrec',
      version: 1,
      app: INFO.app,
      transport: 'sim',
      device: { name: 'x' },
      calibration: null,
      startedAt: INFO.startedAt,
      ...extra,
    });

  it('round-trips, and is absent from an older or complete file', () => {
    const marked = parseBlrec(header({ interrupted: true }));
    expect(marked.ok && marked.value.header.interrupted).toBe(true);
    const text = marked.ok ? serializeBlrec(marked.value) : marked;
    expect(text.ok && text.value).toContain('"interrupted":true');
    for (const extra of [{}, { interrupted: false }]) {
      const plain = parseBlrec(header(extra));
      expect(plain.ok && 'interrupted' in plain.value.header).toBe(false);
    }
  });

  it('must be a boolean', () => {
    expect(parseBlrec(header({ interrupted: 'yes' }))).toMatchObject({
      ok: false,
      error: { code: 'invalid-header' },
    });
  });
});

describe('a recording that starts before the transport opens (#126)', () => {
  it('gives the requests sent before the first answer the time of that answer', async () => {
    const { inner, recorder } = rig();
    recorder.start(INFO);
    await recorder.transport.send(Uint8Array.of(0x15, 0));
    inner.emit(9_000_000, ...STATUS); // a Link clock that has run for 9 s
    inner.emit(9_010_000, 0x34, 1);
    expect(lines(recorder)).toEqual([
      [9_000_000, 'out', 0x15, 0],
      [9_000_000, 'in', ...STATUS],
      [9_010_000, 'in', 0x34, 1],
    ]);
  });

  it('takes the firmware version and the calibration when they become known', () => {
    const { inner, recorder } = rig();
    inner.info = { adapter: 'Test link' };
    recorder.start(INFO);
    inner.info = { adapter: 'Test link', firmwareVersion: '1.2.3', boardAddress: 'secret' };
    recorder.setCalibration('ab'.repeat(24));
    const { header } = recorder.stop();
    expect(header.device).toEqual({ name: INFO.deviceName, linkFirmware: '1.2.3' });
    expect(header.calibration).toBe('ab'.repeat(24));
  });

  it('keeps the calibration it already has, and ignores one while not recording', () => {
    const { recorder } = rig();
    recorder.setCalibration('ff'.repeat(24));
    recorder.start({ ...INFO, calibration: 'ab'.repeat(24) });
    recorder.setCalibration('cd'.repeat(24));
    expect(recorder.stop().header.calibration).toBe('ab'.repeat(24));
    recorder.start(INFO);
    expect(recorder.stop().header.calibration).toBeNull();
  });
});
