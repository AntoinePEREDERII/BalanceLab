import type { Frame, Quad } from '@balancelab/device';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  correctionFactor,
  DEFAULT_WEIGHING,
  kgToLb,
  WeighingMonitor,
  type WeighingState,
} from './index.ts';

type Flags = Frame['flags'];

function frame(tMs: number, totalKg: number, flags: Flags = {}): Frame {
  const q = totalKg / 4;
  const kg: Quad<number> = [q, q, q, q];
  return {
    seq: 0,
    tUs: tMs * 1000,
    raw: [0, 0, 0, 0],
    kg,
    totalKg,
    cop: null,
    button: false,
    flags,
  };
}

/** Feeds `kgAt(i)` every `stepMs` from `fromMs` (included) to `toMs` (included). */
function feed(
  monitor: WeighingMonitor,
  fromMs: number,
  toMs: number,
  kgAt: (i: number) => number,
  { stepMs = 10, flags = {} }: { stepMs?: number; flags?: Flags } = {},
): WeighingState[] {
  const states: WeighingState[] = [];
  for (let t = fromMs, i = 0; t <= toMs; t += stepMs, i++) {
    states.push(monitor.push(frame(t, kgAt(i), flags)));
  }
  return states;
}
const last = (states: WeighingState[]): WeighingState => {
  const s = states.at(-1);
  if (s === undefined) throw new Error('no state');
  return s;
};
const steady = (kg: number) => () => kg;
/** 70 ± d, alternating: over an even count n, the mean is 70 and the SD is d·√(n/(n−1)). */
const alternating = (kg: number, d: number) => (i: number) => kg + (i % 2 === 0 ? d : -d);

describe('occupancy (spec §10.2: total > 5 kg)', () => {
  it('is empty at 5 kg and occupied just above', () => {
    const m = new WeighingMonitor();
    expect(m.push(frame(0, 5)).phase).toBe('empty');
    expect(m.push(frame(10, 5.01)).phase).toBe('measuring');
  });

  it('never locks at or below 5 kg, however still and however long', async () => {
    await fc.assert(
      fc.property(fc.double({ min: -5, max: 5, noNaN: true }), (kg) => {
        const states = feed(new WeighingMonitor(), 0, 3000, steady(kg));
        expect(states.every((s) => s.phase === 'empty' && s.locked === null)).toBe(true);
      }),
    );
  });

  it('starts the window when the person steps on, so the empty board is not averaged in', () => {
    const m = new WeighingMonitor();
    feed(m, 0, 2000, steady(0));
    const on = feed(m, 2010, 3010, steady(60));
    expect(on.findIndex((s) => s.phase === 'locked')).toBe(100); // exactly 1 s after stepping on
    expect(last(on).locked?.kg).toBeCloseTo(60, 9);
  });
});

describe('stability lock (spec §10.2: rolling 1 s SD < 0.1 kg)', () => {
  it('does not lock before a full second', () => {
    const states = feed(new WeighingMonitor(), 0, 990, steady(70));
    expect(states.every((s) => s.phase === 'measuring' && s.sdKg === null)).toBe(true);
  });

  it('locks on the mean of the stable window (hand-computed)', () => {
    // 101 samples 0…1000 ms: 51 at 70.05 and 50 at 69.95.
    // mean = 70 + 0.05/101; SD = √(101·0.0025 − 0.0025/101) / √100 = 0.0502 kg
    const s = last(feed(new WeighingMonitor(), 0, 1000, alternating(70, 0.05)));
    expect(s.phase).toBe('locked');
    expect(s.locked?.kg).toBeCloseTo(70 + 0.05 / 101, 9);
    expect(s.locked?.sdKg).toBeCloseTo(Math.sqrt((101 * 0.0025 - 0.0025 / 101) / 100), 9);
    expect(s.locked?.tUs).toBe(1_000_000);
  });

  it('does not lock when the SD is 0.1 kg or more', () => {
    const states = feed(new WeighingMonitor(), 0, 4000, alternating(70, 0.1));
    expect(last(states).sdKg).toBeGreaterThanOrEqual(0.1);
    expect(states.every((s) => s.phase === 'measuring')).toBe(true);
  });

  it('keeps the locked value fixed while the person stays still', () => {
    const m = new WeighingMonitor();
    const at = last(feed(m, 0, 1000, alternating(70, 0.05))).locked;
    expect(last(feed(m, 1010, 5000, alternating(70, 0.08))).locked).toEqual(at);
  });

  it('works at an irregular rate (PRT-15), without assuming 100 Hz', () => {
    const m = new WeighingMonitor();
    const steps = [2, 18, 28, 5, 18]; // ms
    let t = 0;
    let s = m.push(frame(0, 42));
    for (let i = 0; s.phase !== 'locked' && i < 1000; i++) {
      t += steps[i % steps.length] ?? 0;
      s = m.push(frame(t, 42));
    }
    expect(t).toBeGreaterThanOrEqual(1000);
    expect(t).toBeLessThan(1000 + 28);
    expect(s.locked?.kg).toBeCloseTo(42, 9);
  });

  it('accepts a tuned threshold', () => {
    const m = new WeighingMonitor({ stableSdKg: 0.3 });
    expect(last(feed(m, 0, 1000, alternating(70, 0.2))).phase).toBe('locked');
  });
});

describe('unlock', () => {
  const locked = (kg = 70): WeighingMonitor => {
    const m = new WeighingMonitor();
    expect(last(feed(m, 0, 1000, steady(kg))).phase).toBe('locked');
    return m;
  };

  it('unlocks at once when the person steps off', () => {
    const s = locked().push(frame(1010, 3));
    expect(s.phase).toBe('empty');
    expect(s.locked).toBeNull();
  });

  it('unlocks when the person moves, then locks again when still', () => {
    const m = locked();
    const moving = feed(m, 1010, 2010, (i) => 70 + 3 * Math.sin(i / 8));
    expect(moving.findIndex((s) => s.phase === 'measuring')).toBeLessThan(20); // < 0.2 s
    expect(last(moving).phase).toBe('measuring');
    expect(last(feed(m, 2020, 3020, steady(70))).phase).toBe('locked');
  });

  it('unlocks when the load changes, and locks on the new value only', () => {
    const m = locked();
    const states = feed(m, 1010, 2100, steady(75));
    expect(states[4]?.phase).toBe('measuring'); // within 50 ms
    expect(last(states).locked?.kg).toBeCloseTo(75, 9);
  });

  it('unlocks on a slow drift that never raises the SD', () => {
    // 0.2 kg/s: SD over 1 s = 0.2/√12 = 0.058 kg, below the threshold.
    const states = feed(locked(), 1010, 5000, (i) => 70 + 0.002 * i);
    const firstUnlock = states.find((s) => s.phase !== 'locked');
    expect(firstUnlock).toBeDefined();
    for (const s of states) {
      if (s.locked !== null) expect(Math.abs(s.currentKg - s.locked.kg)).toBeLessThan(0.45);
    }
  });

  it('does not flicker when the SD sits between the lock and unlock thresholds', () => {
    const states = feed(locked(), 1010, 5000, alternating(70, 0.13));
    expect(states.every((s) => s.phase === 'locked')).toBe(true);
  });

  it('still unlocks when many reports are lost', () => {
    // 100 ms between frames: too few samples to lock, but enough to see a movement.
    const m = locked();
    feed(m, 1100, 3000, steady(70), { stepMs: 100 });
    const states = feed(m, 3100, 3500, steady(72), { stepMs: 100 });
    expect(last(states).phase).toBe('measuring');
  });

  it('drops the lock on reset, and keeps the tare', () => {
    const m = new WeighingMonitor();
    feed(m, 0, 1000, steady(1));
    expect(m.tare()).toBe(true);
    feed(m, 1010, 2010, steady(61));
    m.reset();
    const s = m.push(frame(2020, 61));
    expect(s.phase).toBe('measuring');
    expect(s.currentKg).toBeCloseTo(60, 9);
  });
});

describe('gaps (PRT-15, spec §10.1)', () => {
  it('flags a lock whose window holds a short gap as noisy', () => {
    const m = new WeighingMonitor();
    feed(m, 0, 500, steady(70));
    m.push(frame(580, 70, { gapBefore: true }));
    const s = last(feed(m, 590, 1000, steady(70)));
    expect(s.phase).toBe('locked');
    expect(s.locked?.quality).toBe('noisy');
  });

  it('restarts the window, and drops the lock, after a longer gap', () => {
    const m = new WeighingMonitor();
    feed(m, 0, 1000, steady(70));
    expect(m.push(frame(1300, 70, { gapBefore: true })).phase).toBe('measuring');
    expect(last(feed(m, 1310, 2290, steady(70))).phase).toBe('measuring');
    const s = m.push(frame(2300, 70));
    expect(s.phase).toBe('locked');
    expect(s.locked?.quality).toBe('complete'); // the gap is before the window
  });

  it('restarts when time goes backwards', () => {
    const m = new WeighingMonitor();
    feed(m, 0, 1000, steady(70));
    expect(m.push(frame(10, 70)).phase).toBe('measuring');
  });

  it('does not lock on too few samples', () => {
    const states = feed(new WeighingMonitor(), 0, 5000, steady(70), { stepMs: 100 });
    expect(states.every((s) => s.phase === 'measuring')).toBe(true);
  });
});

describe('quality flag of the locked value (spec §10.5)', () => {
  const qualityWith = (flags: Flags) =>
    last(feed(new WeighingMonitor(), 0, 1000, steady(70), { flags })).locked?.quality;

  it.each([
    [{}, 'complete'],
    [{ gapBefore: true }, 'noisy'],
    [{ lowBattery: true }, 'low-battery'],
    [{ clamped: true, lowBattery: true }, 'clipped'],
    [{ overload: true, clamped: true, lowBattery: true }, 'overload'],
  ] as [Flags, string][])('%o → %s', (flags, expected) => {
    expect(qualityWith(flags)).toBe(expected);
  });

  it('keeps a flag seen on a single frame of the window', () => {
    const m = new WeighingMonitor();
    m.push(frame(0, 70, { overload: true }));
    expect(last(feed(m, 10, 1000, steady(70))).locked?.quality).toBe('overload');
  });
});

describe('tare (spec §10.2: captured on an empty board)', () => {
  it('subtracts the mean of the stable empty window, per sensor', () => {
    const m = new WeighingMonitor();
    const s = last(feed(m, 0, 1000, steady(1.2)));
    expect(s.canTare).toBe(true);
    expect(m.tare()).toBe(true);
    for (const kg of m.tareKg) expect(kg).toBeCloseTo(0.3, 9);
    const after = m.push(frame(1010, 1.2));
    expect(after.currentKg).toBeCloseTo(0, 9);
    for (const kg of after.sensorsKg) expect(kg).toBeCloseTo(0, 9);
    expect(last(feed(m, 1020, 2020, steady(71.2))).locked?.kg).toBeCloseTo(70, 9);
  });

  it('accepts a negative zero offset', () => {
    const m = new WeighingMonitor();
    feed(m, 0, 1000, steady(-0.8));
    expect(m.tare()).toBe(true);
    expect(m.push(frame(1010, 69.2)).currentKg).toBeCloseTo(70, 9);
  });

  it('refuses with someone on the board, and changes nothing', () => {
    const m = new WeighingMonitor();
    expect(last(feed(m, 0, 2000, steady(30))).canTare).toBe(false);
    expect(m.tare()).toBe(false);
    expect(m.tareKg).toEqual([0, 0, 0, 0]);
  });

  it('refuses before a stable second, and before any frame', () => {
    const m = new WeighingMonitor();
    expect(m.tare()).toBe(false);
    feed(m, 0, 500, steady(0));
    expect(m.tare()).toBe(false);
    feed(m, 510, 3000, alternating(1, 0.5));
    expect(m.tare()).toBe(false);
  });

  it('judges "empty" on the gross weight, so repeated tares cannot hide a load', () => {
    const m = new WeighingMonitor();
    feed(m, 0, 1000, steady(4));
    expect(m.tare()).toBe(true);
    // 8 kg on the board shows 4 kg net: not occupied, but not an empty board either.
    const s = last(feed(m, 1010, 3000, steady(8)));
    expect(s.phase).toBe('empty');
    expect(s.canTare).toBe(false);
    expect(m.tare()).toBe(false);
  });

  it('replaces the previous tare instead of adding to it, and can be cleared', () => {
    const m = new WeighingMonitor();
    feed(m, 0, 1000, steady(2));
    m.tare();
    feed(m, 1010, 2010, steady(2));
    expect(m.tare()).toBe(true);
    expect(m.push(frame(2020, 2)).currentKg).toBeCloseTo(0, 9);
    m.clearTare();
    expect(m.push(frame(2030, 2)).currentKg).toBeCloseTo(2, 9);
  });
});

describe('per-board correction (spec §10.2)', () => {
  it('is known mass / board value, applied after the tare', () => {
    const factor = correctionFactor(20, 19.6);
    expect(factor).toBeCloseTo(1.020408163, 9);
    const m = new WeighingMonitor({ correction: factor });
    feed(m, 0, 1000, steady(1));
    m.tare();
    expect(last(feed(m, 1010, 2010, steady(50))).locked?.kg).toBeCloseTo(50, 9); // (50 − 1) · 1.0204…
  });

  it('refuses a factor outside 0.8–1.2: that is a fault, not a correction', () => {
    expect(() => correctionFactor(20, 10)).toThrow(RangeError);
    expect(() => correctionFactor(20, 0)).toThrow(RangeError);
    expect(() => new WeighingMonitor({ correction: Number.NaN })).toThrow(RangeError);
    expect(() => new WeighingMonitor({ correction: 1.3 })).toThrow(RangeError);
  });
});

describe('invariants', () => {
  it('a lock is always above 5 kg and always stable', async () => {
    const segment = fc.record({
      kg: fc.double({ min: -2, max: 150, noNaN: true }),
      ms: fc.integer({ min: 50, max: 2500 }),
    });
    await fc.assert(
      fc.property(fc.array(segment, { minLength: 1, maxLength: 8 }), (segments) => {
        const m = new WeighingMonitor();
        let t = 0;
        for (const { kg, ms } of segments) {
          for (const s of feed(m, t, t + ms, steady(kg))) {
            expect(s.phase === 'locked').toBe(s.locked !== null);
            if (s.locked === null) continue;
            expect(s.locked.kg).toBeGreaterThan(DEFAULT_WEIGHING.occupancyKg);
            expect(s.locked.sdKg).toBeLessThan(DEFAULT_WEIGHING.stableSdKg);
          }
          t += ms + 10;
        }
      }),
    );
  });
});

describe('kgToLb', () => {
  it('uses the international pound, 0.45359237 kg exactly', () => {
    expect(kgToLb(0.45359237)).toBe(1);
    expect(kgToLb(70)).toBeCloseTo(154.3236, 4);
  });
});
