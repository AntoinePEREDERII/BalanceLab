import { computeCop } from '@balancelab/protocol';
import { VirtualScheduler } from '@balancelab/transport/testing';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BodySimulator,
  bodyStateAt,
  loadsFor,
  SWAY_CONDITIONS,
  type BodyConfig,
  type ConditionName,
} from './body.ts';

/** Runs a body alone and samples its total and COP every `everyMs`. */
function sample(body: BodyConfig, ms: number, seed = 1, everyMs = 20) {
  const scheduler = new VirtualScheduler();
  const sim = new BodySimulator({ scheduler, setLoad: () => undefined, body, seed });
  sim.start();
  const out: { t: number; total: number; x: number; y: number; loads: number[] }[] = [];
  for (let t = 0; t < ms; t += everyMs) {
    const l = sim.loads;
    out.push({ t, total: l[0] + l[1] + l[2] + l[3], ...sim.copMm, loads: l });
    scheduler.advance(everyMs);
  }
  sim.stop();
  return out;
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const std = (v: number[]) => {
  const m = mean(v);
  return Math.sqrt(mean(v.map((x) => (x - m) ** 2)));
};

describe('body model geometry', () => {
  it('loadsFor inverts the spec §6.4 COP: same total, same COP', async () => {
    await fc.assert(
      fc.property(
        fc.double({ min: 5, max: 200, noNaN: true }),
        fc.double({ min: -216, max: 216, noNaN: true }),
        fc.double({ min: -114, max: 114, noNaN: true }),
        (m, x, y) => {
          const kg = loadsFor(m, { x, y });
          expect(kg[0] + kg[1] + kg[2] + kg[3]).toBeCloseTo(m, 9);
          const { cop } = computeCop(kg);
          expect(cop?.xMm).toBeCloseTo(x, 6);
          expect(cop?.yMm).toBeCloseTo(y, 6);
        },
      ),
    );
  });

  it('a COP past the sensors is held on the edge (no negative load)', () => {
    const kg = loadsFor(70, { x: 400, y: -300 });
    expect(Math.min(...kg)).toBeGreaterThanOrEqual(0);
    expect(computeCop(kg).cop).toEqual({ xMm: 216.5, yMm: -114 });
  });
});

describe('body model sway (Ornstein–Uhlenbeck)', () => {
  it.each(Object.keys(SWAY_CONDITIONS) as ConditionName[])(
    '%s: the sway standard deviation matches the condition within 25 %%',
    (condition) => {
      const c = SWAY_CONDITIONS[condition];
      const s = sample({ massKg: 70, condition }, 300_000, 11);
      // 300 s with τ ≤ 1.5 s gives about 100 independent samples: a standard error near 7 %.
      expect(std(s.map((p) => p.x)) / c.stdMm.x).toBeGreaterThan(0.75);
      expect(std(s.map((p) => p.x)) / c.stdMm.x).toBeLessThan(1.25);
      expect(std(s.map((p) => p.y)) / c.stdMm.y).toBeGreaterThan(0.75);
      expect(std(s.map((p) => p.y)) / c.stdMm.y).toBeLessThan(1.25);
    },
  );

  it('the sway grows from eyes open to eyes closed to foam', () => {
    const amp = (condition: ConditionName) => {
      const s = sample({ massKg: 70, condition }, 120_000, 4);
      return std(s.map((p) => p.y));
    };
    expect(amp('eyes-closed')).toBeGreaterThan(amp('eyes-open') * 1.2);
    expect(amp('foam')).toBeGreaterThan(amp('eyes-closed') * 1.1);
  });

  it('the total load stays at the body mass while standing (sway moves the COP only)', () => {
    const s = sample({ massKg: 70 }, 10_000);
    expect(Math.min(...s.map((p) => p.total))).toBeCloseTo(70, 9);
    expect(Math.max(...s.map((p) => p.total))).toBeCloseTo(70, 9);
  });

  it('is deterministic by seed', () => {
    expect(sample({ massKg: 70 }, 2000, 3)).toEqual(sample({ massKg: 70 }, 2000, 3));
    expect(sample({ massKg: 70 }, 2000, 3)).not.toEqual(sample({ massKg: 70 }, 2000, 4));
  });
});

describe('body model placement and events', () => {
  it('asymmetric weight: 70 % right moves the mean COP to +40 mm and loads the right sensors', () => {
    const s = sample({ massKg: 75, rightShare: 0.7 }, 60_000, 2);
    // Sway (σ 2.5 mm, τ 1.5 s) over 60 s leaves a standard error near 0.6 mm on the mean.
    expect(Math.abs(mean(s.map((p) => p.x)) - 40)).toBeLessThan(2);
    const right = mean(s.map((p) => ((p.loads[0] ?? 0) + (p.loads[1] ?? 0)) / p.total));
    // Right share of the load = (1 + x / (L/2)) / 2 = 0.592 for x = 40 mm, L = 433 mm.
    expect(right).toBeCloseTo((1 + 40 / 216.5) / 2, 2);
  });

  it('single leg: the mean COP is under the stance foot', () => {
    expect(bodyStateAt({ massKg: 70, condition: 'single-leg' }, 0).copMm.x).toBe(100);
  });

  it('step on and step off ramp the load between 0 and the mass', () => {
    const body: BodyConfig = {
      massKg: 60,
      events: [
        { type: 'step-on', startMs: 1000, durationMs: 1000 },
        { type: 'step-off', startMs: 5000, durationMs: 500 },
      ],
    };
    const at = (t: number) => bodyStateAt(body, t).factor;
    expect([at(0), at(1500), at(2000), at(4000), at(5250), at(6000)]).toEqual([
      0, 0.5, 1, 1, 0.5, 0,
    ]);
  });

  it('lean: the COP reaches the target, holds it, and comes back', () => {
    const body: BodyConfig = {
      massKg: 70,
      events: [
        { type: 'lean', startMs: 0, durationMs: 1000, holdMs: 2000, target: { x: 0, y: 60 } },
      ],
    };
    const y = (t: number) => bodyStateAt(body, t).copMm.y;
    expect([y(0), y(1000), y(2500), y(3500), y(4000)]).toEqual([0, 60, 60, 30, 0]);
  });

  it('shift: the weight share ramps to its new value and stays', () => {
    const body: BodyConfig = {
      massKg: 70,
      events: [{ type: 'shift', startMs: 0, durationMs: 1000, rightShare: 0.8 }],
    };
    expect(bodyStateAt(body, 5000).copMm.x).toBeCloseTo(60, 9);
  });

  it('sit-to-stand: seated at 25 %, a peak above 110 %, then standing; the trunk leans forward', () => {
    const body: BodyConfig = {
      massKg: 70,
      events: [{ type: 'sit-to-stand', startMs: 1000, durationMs: 2000 }],
    };
    const s = sample(body, 5000, 1, 5);
    expect(s[0]?.total).toBeCloseTo(17.5, 6);
    expect(Math.max(...s.map((p) => p.total))).toBeGreaterThan(77);
    expect(s.at(-1)?.total).toBeCloseTo(70, 6);
    expect(Math.max(...s.map((p) => bodyStateAt(body, p.t).copMm.y))).toBeCloseTo(30, 0);
  });

  it('jump: zero load for the flight time, a landing peak near 3 times the mass', () => {
    const s = sample(
      { massKg: 70, events: [{ type: 'jump', startMs: 1000, flightMs: 400 }] },
      4000,
      1,
      5,
    );
    const zero = s.filter((p) => p.total === 0);
    expect(zero.length * 5).toBeGreaterThanOrEqual(400);
    expect(zero.length * 5).toBeLessThanOrEqual(410);
    expect(Math.max(...s.map((p) => p.total))).toBeGreaterThan(200);
    expect(s.at(-1)?.total).toBeCloseTo(70, 6);
  });

  it('a condition event changes the sway from its start time', () => {
    const body: BodyConfig = {
      massKg: 70,
      events: [{ type: 'condition', startMs: 1000, condition: 'foam' }],
    };
    expect(bodyStateAt(body, 999).condition).toBe(SWAY_CONDITIONS['eyes-open']);
    expect(bodyStateAt(body, 1000).condition).toBe(SWAY_CONDITIONS.foam);
  });
});
