/**
 * The live view model of the Measure screen (MES-01): the latest Frame, a
 * short COP trail, packet loss and the quality flag. Frames arrive at the
 * report rate; the screen reads a snapshot once per animation frame, so the
 * two rates stay decoupled.
 */
import type { Frame, Quad, SessionStats } from '@balancelab/device';
import type { QualityFlag } from '../components/QualityBadge.tsx';

export interface LiveContext {
  /** Spec §11: the connection was lost during this session. */
  interrupted: boolean;
  /** From status reports (PRT-20); null until known. */
  lowBattery: boolean | null;
}

export interface CopPoint {
  xMm: number;
  yMm: number;
}

export interface LiveSnapshot {
  seq: number;
  kg: Quad<number>;
  totalKg: number;
  /** Null when the total is below copMinKg (spec §6.4). */
  cop: CopPoint | null;
  /** Oldest first; broken at a null COP or a gap, so no line crosses missing data. */
  trail: CopPoint[];
  quality: QualityFlag;
  /** PRT-11: the front button. */
  button: boolean;
  lossRate: number;
  gaps: number;
}

export interface LiveViewOptions {
  /** How long the COP trail lasts. Default 1 s. */
  trailMs?: number;
}

/**
 * Spec §10.5: one flag per result, the most serious first. `noisy` needs a
 * signal-quality rule from packages/signal and is not derived here.
 */
export function qualityOf(frame: Frame, context: LiveContext): QualityFlag {
  if (frame.flags.overload === true) return 'overload';
  if (frame.flags.clamped === true) return 'clipped';
  if (frame.flags.lowBattery === true || context.lowBattery === true) return 'low-battery';
  if (context.interrupted) return 'interrupted';
  return 'complete';
}

interface TrailPoint extends CopPoint {
  tUs: number;
}

export class LiveView {
  readonly #trailUs: number;
  #latest: Frame | null = null;
  #trail: TrailPoint[] = [];

  constructor(options: LiveViewOptions = {}) {
    this.#trailUs = (options.trailMs ?? 1000) * 1000;
  }

  push(frame: Frame): void {
    this.#latest = frame;
    if (frame.cop === null || frame.flags.gapBefore === true) this.#trail = [];
    if (frame.cop !== null) this.#trail.push({ ...frame.cop, tUs: frame.tUs });
    const oldest = frame.tUs - this.#trailUs;
    const keepFrom = this.#trail.findIndex((p) => p.tUs >= oldest);
    if (keepFrom > 0) this.#trail = this.#trail.slice(keepFrom);
  }

  snapshot(stats: SessionStats, context: LiveContext): LiveSnapshot | null {
    const f = this.#latest;
    if (f === null) return null;
    return {
      seq: f.seq,
      kg: f.kg,
      totalKg: f.totalKg,
      cop: f.cop,
      trail: this.#trail.map(({ xMm, yMm }) => ({ xMm, yMm })),
      quality: qualityOf(f, context),
      button: f.button,
      lossRate: stats.lossRate,
      gaps: stats.gaps,
    };
  }
}
