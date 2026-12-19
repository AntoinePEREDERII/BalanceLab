import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeCop, DEFAULT_COP_MIN_KG, DEFAULT_GEOMETRY } from './cop.ts';

describe('COP (spec §6.4, hand-computed)', () => {
  it('centred load gives the origin', () => {
    expect(computeCop([10, 10, 10, 10])).toEqual({ xMm: 0, yMm: 0 });
  });

  it('all load on TR sits on the top-right sensor', () => {
    expect(computeCop([20, 0, 0, 0])).toEqual({ xMm: 216.5, yMm: 114 });
  });

  it('right half heavier moves +x; top half heavier moves +y', () => {
    // x = 216.5 · (30 − 10) / 40 = 108.25; y = 114 · (20 − 20) / 40 = 0
    expect(computeCop([15, 15, 5, 5])).toEqual({ xMm: 108.25, yMm: 0 });
    // y = 114 · (30 − 10) / 40 = 57
    expect(computeCop([15, 5, 15, 5])).toEqual({ xMm: 0, yMm: 57 });
  });

  it('prt17_cop_geometry_configurable: W = 228 by default, 238 on request', () => {
    expect(DEFAULT_GEOMETRY).toEqual({ lengthMm: 433, widthMm: 228 });
    expect(computeCop([20, 0, 0, 0], { geometry: { lengthMm: 433, widthMm: 238 } })).toEqual({
      xMm: 216.5,
      yMm: 119,
    });
  });

  it('null below the minimum load', () => {
    expect(DEFAULT_COP_MIN_KG).toBe(2);
    expect(computeCop([0.4, 0.4, 0.4, 0.4])).toBeNull();
    expect(computeCop([0.5, 0.5, 0.5, 0.5])).not.toBeNull();
    expect(computeCop([5, 5, 5, 5], { copMinKg: 30 })).toBeNull();
    expect(computeCop([0, 0, 0, 0], { copMinKg: 0 })).toBeNull();
    expect(computeCop([Number.NaN, 0, 0, 0])).toBeNull();
  });

  it('a negative sensor is held on the board edge', () => {
    // raw formula: x = 216.5 · (10 − (−5)) / 5 = 649.5 → held at 216.5
    expect(computeCop([10, 0, -5, 0])?.xMm).toBe(216.5);
  });
});

const kg = fc.double({ min: -20, max: 200, noNaN: true });

describe('COP properties', () => {
  it('the COP stays inside the board', async () => {
    await fc.assert(
      fc.property(fc.tuple(kg, kg, kg, kg), fc.integer({ min: 200, max: 300 }), (q, w) => {
        const geometry = { lengthMm: 433, widthMm: w };
        const cop = computeCop(q, { geometry });
        if (cop === null) return;
        expect(Math.abs(cop.xMm)).toBeLessThanOrEqual(433 / 2);
        expect(Math.abs(cop.yMm)).toBeLessThanOrEqual(w / 2);
      }),
    );
  });

  it('mirroring left and right negates x', async () => {
    const pos = fc.double({ min: 0, max: 200, noNaN: true });
    await fc.assert(
      fc.property(pos, pos, pos, pos, (tr, br, tl, bl) => {
        const a = computeCop([tr, br, tl, bl]);
        const b = computeCop([tl, bl, tr, br]);
        if (a === null || b === null) {
          expect(a).toBe(b);
          return;
        }
        expect(b.xMm).toBeCloseTo(-a.xMm, 9);
        expect(b.yMm).toBeCloseTo(a.yMm, 9);
      }),
    );
  });
});
