import { describe, expect, it, vi } from 'vitest';
import type { Blrec, BlrecHeader } from '../blrec/blrec.ts';
import type { RawReport, TransportState } from '../contract.ts';
import { describeTransportContract } from '../testing/transport-contract.ts';
import { VirtualScheduler } from '../testing/virtual-scheduler.ts';
import { recordTransport } from './recorder.ts';
import { ReplayError, ReplayTransport } from './replay.ts';

const HEADER: BlrecHeader = {
  format: 'blrec',
  version: 1,
  app: { name: 'BalanceLab', version: '0.0.0' },
  transport: 'sim',
  device: { name: 'Nintendo RVL-WBC-01', address: '00:11:22:33:44:55' },
  calibration: null,
  startedAt: '2026-12-19T10:00:00.000Z',
};

/** Simulated session (synthetic bytes): one output report, three input reports. */
const SESSION: Blrec = {
  header: HEADER,
  records: [
    { t: 1_000_000, dir: 'out', bytes: Uint8Array.of(0x12, 0x04, 0x34) },
    { t: 1_002_000, dir: 'in', bytes: Uint8Array.of(0x22, 0x00, 0x00, 0x12, 0x00) },
    { t: 1_012_000, dir: 'in', bytes: Uint8Array.of(0x34, 0x00, 0x00, 0x01) },
    { t: 1_030_000, dir: 'in', bytes: Uint8Array.of(0x34, 0x00, 0x08, 0x02) },
  ],
};

function setup(blrec: Blrec = SESSION, speed?: number) {
  const scheduler = new VirtualScheduler();
  const transport = new ReplayTransport(
    blrec,
    speed === undefined ? { scheduler } : { scheduler, speed },
  );
  const reports: { at: number; r: RawReport }[] = [];
  const states: TransportState[] = [];
  transport.onReport((r) => reports.push({ at: scheduler.now(), r }));
  transport.onState((s) => states.push(s));
  return { scheduler, transport, reports, states };
}

describeTransportContract('replay', () => {
  const scheduler = new VirtualScheduler();
  const transport = new ReplayTransport(SESSION, { scheduler });
  return {
    transport,
    produceReports: () => {
      scheduler.advance(1_000);
      return Promise.resolve();
    },
  };
});

describe('ReplayTransport (spec §9, level 3)', () => {
  it('plays input reports at real time, relative to the first record', async () => {
    const { scheduler, transport, reports } = setup();
    await transport.open();
    scheduler.advance(1);
    expect(reports).toHaveLength(0);
    scheduler.advance(1);
    expect(reports.map((x) => x.at)).toEqual([2]);
    scheduler.advance(100);
    expect(reports.map((x) => x.at)).toEqual([2, 12, 30]);
    expect(reports.map((x) => x.r.tUs)).toEqual([1_002_000, 1_012_000, 1_030_000]);
    expect(reports.map((x) => Array.from(x.r.bytes))).toEqual([
      [0x22, 0x00, 0x00, 0x12, 0x00],
      [0x34, 0x00, 0x00, 0x01],
      [0x34, 0x00, 0x08, 0x02],
    ]);
  });

  it('plays accelerated', async () => {
    const { scheduler, transport, reports } = setup(SESSION, 10);
    await transport.open();
    scheduler.advance(10);
    expect(reports.map((x) => Number(x.at.toFixed(6)))).toEqual([0.2, 1.2, 3]);
  });

  it('plays as fast as possible with speed Infinity', async () => {
    const { scheduler, transport, reports } = setup(SESSION, Number.POSITIVE_INFINITY);
    await transport.open();
    scheduler.advance(0);
    expect(reports).toHaveLength(3);
  });

  it('keeps recorded timestamps whatever the speed', async () => {
    const { scheduler, transport, reports } = setup(SESSION, 4);
    await transport.open();
    scheduler.advance(100);
    expect(reports.map((x) => x.r.tUs)).toEqual([1_002_000, 1_012_000, 1_030_000]);
  });

  it('ends in disconnected after the last record', async () => {
    const { scheduler, transport, states } = setup();
    await transport.open();
    scheduler.advance(29);
    expect(states.at(-1)).toBe('connected');
    scheduler.advance(1);
    expect(states).toEqual(['connecting', 'connected', 'disconnected']);
    expect(scheduler.pending).toBe(0);
  });

  it('ends at once for a recording without input reports', async () => {
    const { scheduler, transport, states } = setup({ header: HEADER, records: [] });
    await transport.open();
    scheduler.advance(0);
    expect(states).toEqual(['connecting', 'connected', 'disconnected']);
  });

  it('does not replay output reports; it keeps what the host sends', async () => {
    const { transport, reports } = setup();
    await transport.open();
    await transport.send(Uint8Array.of(0x15, 0x00));
    expect(transport.sent.map((s) => Array.from(s.bytes))).toEqual([[0x15, 0x00]]);
    expect(reports).toHaveLength(0);
  });

  it.each([
    ['link-serial', 'link'],
    ['link-webserial', 'link'],
    ['bt-hid', 'native'],
    ['webhid', 'js'],
    ['sim', 'js'],
    ['replay', 'js'],
  ] as const)('reports from a %s recording carry the %s clock', async (kind, clock) => {
    const { scheduler, transport, reports } = setup({
      ...SESSION,
      header: { ...HEADER, transport: kind },
    });
    await transport.open();
    scheduler.advance(100);
    expect(new Set(reports.map((x) => x.r.clock))).toEqual(new Set([clock]));
  });

  it('copies the board address into info', () => {
    const { transport } = setup();
    expect(transport.kind).toBe('replay');
    expect(transport.info).toEqual({ adapter: 'Replay', boardAddress: '00:11:22:33:44:55' });
    const noAddress = new ReplayTransport({
      header: { ...HEADER, device: { name: 'x' } },
      records: [],
    });
    expect(noAddress.info).toEqual({ adapter: 'Replay' });
  });

  it('stops when the open signal is aborted during playback', async () => {
    const { scheduler, transport, reports, states } = setup();
    const ctl = new AbortController();
    await transport.open(ctl.signal);
    scheduler.advance(5);
    ctl.abort();
    scheduler.advance(100);
    expect(reports).toHaveLength(1);
    expect(states.at(-1)).toBe('disconnected');
  });

  it('gives typed errors', async () => {
    const { transport } = setup();
    await expect(transport.send(Uint8Array.of(0x15, 0x00))).rejects.toMatchObject({
      code: 'not-open',
    });
    await transport.open();
    await expect(transport.open()).rejects.toMatchObject({ code: 'already-open' });
    await expect(transport.send(new Uint8Array())).rejects.toMatchObject({
      code: 'invalid-report',
    });
    await transport.close();
    await expect(transport.open()).rejects.toMatchObject({ code: 'closed' });
    await expect(transport.open(AbortSignal.abort())).rejects.toBeInstanceOf(ReplayError);
    expect(() => new ReplayTransport(SESSION, { speed: 0 })).toThrow(ReplayError);
    expect(() => new ReplayTransport(SESSION, { speed: Number.NaN })).toThrow(ReplayError);
  });

  it('isolates listeners from each other and from the caller', async () => {
    const { scheduler, transport } = setup();
    const got: number[] = [];
    transport.onReport((r) => {
      r.bytes[0] = 0xff;
    });
    transport.onReport((r) => got.push(r.bytes[0] ?? -1));
    await transport.open();
    scheduler.advance(100);
    await transport.close();
    const second = setup();
    await second.transport.open();
    second.scheduler.advance(100);
    expect(got).toEqual([0x22, 0x34, 0x34]);
    expect(second.reports[0]?.r.bytes[0]).toBe(0x22);
  });
});

describe('ReplayTransport playback controls (REC-01)', () => {
  it('pauses and resumes where it stopped', async () => {
    const { scheduler, transport, reports, states } = setup();
    await transport.open();
    scheduler.advance(5); // report at 2 ms delivered
    transport.pause();
    expect(transport.paused).toBe(true);
    expect(transport.positionMs).toBeCloseTo(5, 6);
    scheduler.advance(10_000);
    expect(reports).toHaveLength(1);
    expect(states.at(-1)).toBe('connected');
    transport.resume();
    scheduler.advance(7);
    expect(reports).toHaveLength(2); // 12 ms of recording
    scheduler.advance(18);
    expect(reports).toHaveLength(3);
    expect(states.at(-1)).toBe('disconnected');
    expect(transport.positionMs).toBe(transport.durationMs);
  });

  it('changes speed while playing, without a jump, and while paused', async () => {
    const { scheduler, transport, reports } = setup();
    await transport.open();
    scheduler.advance(4);
    transport.setSpeed(2);
    expect(transport.speed).toBe(2);
    expect(transport.positionMs).toBeCloseTo(4, 6);
    scheduler.advance(4); // 4 + 2 × 4 = 12 ms
    expect(reports).toHaveLength(2);
    transport.pause();
    transport.setSpeed(0.5);
    scheduler.advance(1000);
    expect(transport.positionMs).toBeCloseTo(12, 6);
    transport.resume();
    scheduler.advance(35);
    expect(reports).toHaveLength(2);
    scheduler.advance(1); // 12 + 0.5 × 36 = 30 ms
    expect(reports).toHaveLength(3);
    expect(() => {
      transport.setSpeed(0);
    }).toThrow(ReplayError);
  });

  it('knows its duration and position before, during and after', async () => {
    const { scheduler, transport } = setup(SESSION, Number.POSITIVE_INFINITY);
    expect(transport.durationMs).toBe(30);
    expect(transport.positionMs).toBe(0);
    transport.pause(); // nothing to pause yet
    expect(transport.paused).toBe(false);
    await transport.open();
    expect(transport.positionMs).toBe(0);
    scheduler.advance(0);
    expect(transport.positionMs).toBe(30);
    expect(setup({ header: HEADER, records: [] }).transport.durationMs).toBe(0);
  });

  it('can be closed while paused', async () => {
    const { scheduler, transport, states } = setup();
    await transport.open();
    transport.pause();
    await transport.close();
    transport.resume();
    scheduler.advance(100);
    expect(states.at(-1)).toBe('disconnected');
    expect(scheduler.pending).toBe(0);
  });
});

describe('ReplayTransport listener errors', () => {
  it('a throwing listener neither stops playback nor starves the others', async () => {
    const deferred: (() => void)[] = [];
    const spy = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation((cb) => {
      deferred.push(cb);
    });
    try {
      const { scheduler, transport, reports } = setup();
      transport.onReport(() => {
        throw new Error('listener bug');
      });
      await transport.open();
      scheduler.advance(100);
      expect(reports).toHaveLength(3);
      expect(deferred).toHaveLength(3);
      expect(() => deferred[0]?.()).toThrow('listener bug');
    } finally {
      spy.mockRestore();
    }
  });
});

describe('recordTransport', () => {
  it('a replayed session recorded again gives the same reports and timestamps', async () => {
    const { scheduler, transport } = setup();
    const rec = recordTransport(transport, {
      app: HEADER.app,
      device: HEADER.device,
      calibration: null,
      startedAt: HEADER.startedAt,
      nowUs: () => 1_000_000 + scheduler.now() * 1000,
    });
    await rec.transport.open();
    await rec.transport.send(Uint8Array.of(0x12, 0x04, 0x34));
    scheduler.advance(100);
    const copy = rec.stop();
    expect(copy.header).toEqual({ ...HEADER, transport: 'replay' });
    expect(copy.records).toEqual(SESSION.records);
  });

  it('keeps timestamps non-decreasing when two clocks disagree', async () => {
    const { scheduler, transport } = setup();
    const rec = recordTransport(transport, {
      app: HEADER.app,
      device: HEADER.device,
      calibration: null,
      startedAt: HEADER.startedAt,
      nowUs: () => 5_000_000, // host clock far ahead of the recorded board clock
    });
    await rec.transport.open();
    await rec.transport.send(Uint8Array.of(0x15, 0x00));
    scheduler.advance(100);
    const ts = rec.stop().records.map((r) => r.t);
    expect(ts).toEqual([5_000_000, 5_000_000, 5_000_000, 5_000_000]);
  });

  it('stops recording on stop and forwards everything else', async () => {
    const { scheduler, transport } = setup();
    const rec = recordTransport(transport, {
      app: HEADER.app,
      device: HEADER.device,
      calibration: null,
      startedAt: HEADER.startedAt,
      nowUs: () => 0,
    });
    expect(rec.transport.kind).toBe('replay');
    expect(rec.transport.info).toBe(transport.info);
    const states: TransportState[] = [];
    rec.transport.onState((s) => states.push(s));
    let seen = 0;
    rec.transport.onReport(() => seen++);
    await rec.transport.open();
    scheduler.advance(5);
    const partial = rec.stop();
    scheduler.advance(100);
    await rec.transport.close();
    expect(partial.records).toHaveLength(1);
    expect(seen).toBe(3);
    expect(states).toEqual(['connecting', 'connected', 'disconnected']);
  });
});
