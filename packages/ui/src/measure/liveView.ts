/**
 * The live view model of the Measure screen (MES-01, MES-02): the latest
 * Frame, the weighing state, a short COP trail, packet loss and the quality flag. Frames arrive at the
 * report rate; the screen reads a snapshot once per animation frame, so the
 * two rates stay decoupled.
 */
import type { Frame, Quad, SessionStats } from '@balancelab/device';
import { WeighingMonitor, type QualityFlag, type WeighingState } from '@balancelab/signal';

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
  /** Net of the tare, like `totalKg`. */
  kg: Quad<number>;
  totalKg: number;
  /** The locked weight carries its own quality flag, for the second it was averaged over. */
  weighing: Pick<WeighingState, 'phase' | 'locked'>;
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
  /** Kept outside when the tare must outlive the view. */
  monitor?: WeighingMonitor;
}

/** Spec §10.5: one flag per result, the most serious one. Least serious first. */
const SEVERITY: readonly QualityFlag[] = [
  'complete',
  'noisy',
  'interrupted',
  'low-battery',
  'clipped',
  'overload',
];

function worst(...flags: QualityFlag[]): QualityFlag {
  return flags.reduce((a, b) => (SEVERITY.indexOf(b) > SEVERITY.indexOf(a) ? b : a));
}

function contextQuality(context: LiveContext): QualityFlag {
  if (context.lowBattery === true) return 'low-battery';
  return context.interrupted ? 'interrupted' : 'complete';
}

/** Flag of the live values. `noisy` needs a window of frames, so only a locked weight can have it. */
export function qualityOf(frame: Frame, context: LiveContext): QualityFlag {
  return worst(
    contextQuality(context),
    frame.flags.lowBattery === true ? 'low-battery' : 'complete',
    frame.flags.clamped === true ? 'clipped' : 'complete',
    frame.flags.overload === true ? 'overload' : 'complete',
  );
}

interface TrailPoint extends CopPoint {
  tUs: number;
}

export class LiveView {
  readonly #trailUs: number;
  readonly #monitor: WeighingMonitor;
  #latest: { frame: Frame; weighing: WeighingState } | null = null;
  #trail: TrailPoint[] = [];

  constructor(options: LiveViewOptions = {}) {
    this.#trailUs = (options.trailMs ?? 1000) * 1000;
    this.#monitor = options.monitor ?? new WeighingMonitor();
  }

  push(frame: Frame): void {
    this.#latest = { frame, weighing: this.#monitor.push(frame) };
    if (frame.cop === null || frame.flags.gapBefore === true) this.#trail = [];
    if (frame.cop !== null) this.#trail.push({ ...frame.cop, tUs: frame.tUs });
    const oldest = frame.tUs - this.#trailUs;
    const keepFrom = this.#trail.findIndex((p) => p.tUs >= oldest);
    if (keepFrom > 0) this.#trail = this.#trail.slice(keepFrom);
  }

  snapshot(stats: SessionStats, context: LiveContext): LiveSnapshot | null {
    if (this.#latest === null) return null;
    const { frame: f, weighing: w } = this.#latest;
    return {
      seq: f.seq,
      kg: w.sensorsKg,
      totalKg: w.currentKg,
      weighing: {
        phase: w.phase,
        locked:
          w.locked === null
            ? null
            : { ...w.locked, quality: worst(w.locked.quality, contextQuality(context)) },
      },
      cop: f.cop,
      trail: this.#trail.map(({ xMm, yMm }) => ({ xMm, yMm })),
      quality: qualityOf(f, context),
      button: f.button,
      lossRate: stats.lossRate,
      gaps: stats.gaps,
    };
  }
}
