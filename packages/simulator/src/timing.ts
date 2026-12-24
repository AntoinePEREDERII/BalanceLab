/**
 * Interval models for the data reports (PRT-15, spec §9 level 2). The board
 * samples irregularly: S11 saw a fast regime (> 100 Hz), a moderate one
 * (≈ 54 Hz) and a slow one (≈ 35 Hz) alternate within a recording, with
 * intervals clustered around 1–5, 18 and 28 ms. The literature model below
 * reproduces that shape. Its cluster widths, dwell times and weights are
 * simulator choices, to replace with the J+21 histograms (golden traces).
 */
import type { Prng } from './prng.ts';

/** Intervals drawn uniformly in [minMs, maxMs], chosen with this weight. */
export interface IntervalCluster {
  minMs: number;
  maxMs: number;
  weight: number;
}

/** A sampling regime: its interval clusters and how long it lasts (exponential mean). */
export interface TimingRegime {
  name: string;
  clusters: IntervalCluster[];
  meanDwellMs: number;
}

/** Regimes alternate; the next one is drawn uniformly among the others. */
export interface TimingModel {
  regimes: TimingRegime[];
}

/** PRT-15, literature model (S11). Simulated, not measured on a board. */
export const PRT15_LITERATURE_TIMING: Readonly<TimingModel> = {
  regimes: [
    {
      name: 'fast',
      clusters: [
        { minMs: 1, maxMs: 5, weight: 0.8 },
        { minMs: 17, maxMs: 19, weight: 0.2 },
      ],
      meanDwellMs: 2000,
    },
    {
      name: 'moderate',
      clusters: [
        { minMs: 17, maxMs: 19, weight: 0.9 },
        { minMs: 27, maxMs: 29, weight: 0.1 },
      ],
      meanDwellMs: 4000,
    },
    { name: 'slow', clusters: [{ minMs: 27, maxMs: 29, weight: 1 }], meanDwellMs: 4000 },
  ],
};

function pick<T extends { weight: number }>(items: readonly T[], prng: Prng): T {
  const total = items.reduce((s, i) => s + i.weight, 0);
  let r = prng.next() * total;
  for (const item of items) {
    r -= item.weight;
    if (r < 0) return item;
  }
  /* v8 ignore next -- rounding at the very end of the range */
  return items[items.length - 1] as T;
}

/** Returns a function that draws the next interval, in ms (at least 1). Seeded through `prng`. */
export function createIntervalSource(model: TimingModel, prng: Prng): () => number {
  const regimes = model.regimes;
  if (regimes.length === 0) throw new Error('a timing model needs at least one regime');
  let index = prng.int(0, regimes.length - 1);
  const dwell = () => -Math.log(1 - prng.next()) * (regimes[index]?.meanDwellMs ?? 0);
  let left = dwell();
  return () => {
    if (left <= 0 && regimes.length > 1) {
      const step = prng.int(1, regimes.length - 1);
      index = (index + step) % regimes.length;
      left = dwell();
    }
    const regime = regimes[index] as TimingRegime;
    const c = pick(regime.clusters, prng);
    const ms = Math.max(1, c.minMs + prng.next() * (c.maxMs - c.minMs));
    left -= ms;
    return ms;
  };
}
