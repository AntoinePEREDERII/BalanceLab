/**
 * Level 2 sensor and transport models (spec §9, #8). Statistical checks use
 * fixed seeds; every tolerance below is stated with its reason.
 */
import { decodeBoardData, decodeInput } from '@balancelab/protocol';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import type { BoardProfile } from './profile.ts';
import { createPrng } from './prng.ts';
import { createIntervalSource, PRT15_LITERATURE_TIMING } from './timing.ts';
import { VirtualBoard } from './virtual-board.ts';

/** A powered, initialised board streaming mode 0x34 continuously (PRT-23, PRT-32). */
function streaming(profile: Partial<BoardProfile> = {}, seed = 1) {
  const scheduler = new VirtualScheduler();
  const board = new VirtualBoard({ scheduler, profile, seed });
  const data: { tUs: number; bytes: Uint8Array }[] = [];
  const status: Uint8Array[] = [];
  board.onReport((bytes, tUs) => {
    if (bytes[0] === 0x34) data.push({ tUs, bytes });
    if (bytes[0] === 0x20) status.push(bytes);
  });
  board.powerOn();
  const tx = (b: number[]) => {
    const r = new Uint8Array(Math.max(b.length, b[0] === 0x16 ? 22 : b.length));
    r.set(b);
    board.receive(r);
    scheduler.advance(10);
  };
  tx([0x16, 0x04, 0xa4, 0x00, 0xf0, 0x01, 0x55]);
  tx([0x16, 0x04, 0xa4, 0x00, 0xfb, 0x01, 0x00]);
  tx([0x12, 0x04, 0x34]);
  data.length = 0;
  const t0 = scheduler.now();
  return { scheduler, board, data, status, tx, t0 };
}

const gapsMs = (data: { tUs: number }[]) =>
  data.slice(1).map((d, i) => (d.tUs - (data[i]?.tUs ?? 0)) / 1000);

describe('PRT-15 interval model', () => {
  it('prt15_interval_distribution: the literature model shows the 1–5, 18 and 28 ms clusters', () => {
    const { scheduler, data } = streaming({ timing: PRT15_LITERATURE_TIMING }, 3);
    scheduler.advance(120_000);
    const gaps = gapsMs(data);
    const share = (lo: number, hi: number) =>
      gaps.filter((g) => g >= lo && g <= hi).length / gaps.length;
    // Each cluster holds a clear share of the intervals, and almost nothing falls between them.
    expect(share(1, 5)).toBeGreaterThan(0.15);
    expect(share(16, 20)).toBeGreaterThan(0.15);
    expect(share(26, 30)).toBeGreaterThan(0.15);
    expect(share(1, 5) + share(16, 20) + share(26, 30)).toBeGreaterThan(0.97);
    // S11 reports an average near 63 Hz; the model is a mixture, so allow 45 to 90 Hz.
    const hz = gaps.length / (gaps.reduce((a, b) => a + b, 0) / 1000);
    expect(hz).toBeGreaterThan(45);
    expect(hz).toBeLessThan(90);
  });

  it('prt15_regimes: the rate changes during a recording (fast, moderate, slow)', () => {
    const { scheduler, data } = streaming({ timing: PRT15_LITERATURE_TIMING }, 3);
    scheduler.advance(60_000);
    const perSecond = new Map<number, number>();
    for (const d of data) {
      const s = Math.floor(d.tUs / 1e6);
      perSecond.set(s, (perSecond.get(s) ?? 0) + 1);
    }
    const rates = [...perSecond.values()];
    expect(Math.max(...rates)).toBeGreaterThan(100);
    expect(Math.min(...rates)).toBeLessThan(45);
  });

  it('is deterministic by seed and differs between seeds', () => {
    const draw = (seed: number) => {
      const next = createIntervalSource(PRT15_LITERATURE_TIMING, createPrng(seed));
      return Array.from({ length: 200 }, () => next());
    };
    expect(draw(9)).toEqual(draw(9));
    expect(draw(9)).not.toEqual(draw(10));
    expect(Math.min(...draw(9))).toBeGreaterThanOrEqual(1);
  });

  it('without a timing model, the level 1 fixed interval is unchanged', () => {
    const { scheduler, data } = streaming();
    scheduler.advance(1000);
    expect(new Set(gapsMs(data))).toEqual(new Set([10]));
  });
});

describe('transport faults', () => {
  it('loss: the drop rate follows the configured probability (seeded)', () => {
    const { scheduler, data } = streaming(
      { loss: { probability: 0.2, burstEnter: 0, burstExit: 1 } },
      4,
    );
    scheduler.advance(100_000); // 10 000 samples at 10 ms
    const lost = 1 - data.length / 10_000;
    // Binomial, n = 10 000, p = 0.2: σ = 0.4 %, so ±2 % is five σ.
    expect(lost).toBeGreaterThan(0.18);
    expect(lost).toBeLessThan(0.22);
  });

  it('bursts: losses come in runs whose mean length is 1 / burstExit', () => {
    const { scheduler, data } = streaming(
      { loss: { probability: 0, burstEnter: 0.01, burstExit: 0.2 } },
      5,
    );
    scheduler.advance(200_000);
    const runs = gapsMs(data)
      .filter((g) => g > 10)
      .map((g) => g / 10 - 1);
    const mean = runs.reduce((a, b) => a + b, 0) / runs.length;
    expect(runs.length).toBeGreaterThan(100);
    // Geometric run lengths with mean 5; with over 100 runs the mean stays within 4 to 6.
    expect(mean).toBeGreaterThan(4);
    expect(mean).toBeLessThan(6);
  });

  it('dropout: no data during the window, then reports again (the board stays powered)', () => {
    const { scheduler, board, data, t0 } = streaming({
      dropouts: [{ startMs: 1000, durationMs: 700 }],
    });
    scheduler.advance(3000);
    const start = (t0 - 30 + 1000) * 1000; // dropouts count from power-on, 30 ms before t0
    const inside = data.filter((d) => d.tUs > start && d.tUs < start + 700_000);
    expect(inside).toHaveLength(0);
    expect(data.some((d) => d.tUs > start + 700_000)).toBe(true);
    expect(board.powered).toBe(true);
  });

  it('acks and status reports are not lost: the model drops data reports only', () => {
    const { tx, status } = streaming({ loss: { probability: 1, burstEnter: 0, burstExit: 1 } });
    tx([0x15, 0x00]);
    expect(status).toHaveLength(1);
  });
});

describe('sensor model', () => {
  const decode = (bytes: Uint8Array) => {
    const r = decodeInput(bytes);
    if (!r.ok || r.value.type !== 'data') throw new Error('not data');
    const d = decodeBoardData(r.value.extension);
    if (!d.ok) throw d.error;
    return d.value;
  };

  it('offset drift: each sensor moves by its rate per minute', () => {
    const { scheduler, data } = streaming({ offsetDriftRawPerMin: [6, 0, -6, 0] });
    scheduler.advance(10 * 60_000);
    const first = decode(data[0]?.bytes ?? new Uint8Array());
    const last = decode(data.at(-1)?.bytes ?? new Uint8Array());
    // About 10 minutes: 60 counts, ±1 for the sample timing and the rounding.
    expect(last.raw[0] - first.raw[0]).toBeGreaterThanOrEqual(59);
    expect(last.raw[0] - first.raw[0]).toBeLessThanOrEqual(61);
    expect(last.raw[1]).toBe(first.raw[1]);
    expect(last.raw[2] - first.raw[2]).toBeLessThanOrEqual(-59);
  });

  it('prt19_thermal_drift: the temperature byte follows its rate and stays in a byte', () => {
    const { scheduler, data } = streaming({ temperatureRaw: 0x1a, temperatureDriftRawPerMin: 0.5 });
    scheduler.advance(20 * 60_000);
    expect(decode(data.at(-1)?.bytes ?? new Uint8Array()).temperatureRaw).toBe(0x1a + 10);
  });

  it('prt20_battery_drain: byte 10 and VV fall; the status flag turns on below lowBatteryRaw', () => {
    const { scheduler, data, status, tx } = streaming({
      batteryRaw: 0x70,
      statusBattery: 0x70,
      batteryDrainRawPerMin: 1,
      lowBatteryRaw: 0x6a,
    });
    tx([0x15, 0x00]);
    scheduler.advance(10 * 60_000);
    tx([0x15, 0x00]);
    expect(decode(data.at(-1)?.bytes ?? new Uint8Array()).batteryRaw).toBe(0x70 - 10);
    const [before, after] = status.map((b) => decodeInput(b));
    if (before?.ok !== true || after?.ok !== true) throw new Error('status');
    if (before.value.type !== 'status' || after.value.type !== 'status') throw new Error('status');
    expect(before.value.batteryLow).toBe(false);
    expect(after.value.batteryLow).toBe(true);
    expect(after.value.battery).toBe(0x70 - 10);
  });
});
