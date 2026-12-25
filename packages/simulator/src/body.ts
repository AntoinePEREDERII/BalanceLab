/**
 * Body model of the simulator (spec §9, level 2, #8): a person standing on
 * the board, as the load on each sensor over time.
 *
 * - The centre of pressure sways as a 2-D Ornstein–Uhlenbeck process, one per
 *   axis, with a standard deviation and a time constant per condition.
 * - Feet placement and the left/right weight share set the mean COP.
 * - Events (step on and off, lean, weight shift, sit-to-stand, jump, a new
 *   condition) shape the total load and the COP.
 *
 * Every number here is a simulator choice, chosen to look plausible. None is
 * a clinical reference value or a norm. Coordinates follow spec §6.4: origin
 * at the board centre, +x to the user's right, +y to the board front.
 */
import { DEFAULT_GEOMETRY, type BoardGeometry, type Quad } from '@balancelab/protocol';
import type { Scheduler } from '@balancelab/transport';
import { createPrng, type Prng } from './prng.ts';

/** Sway of one condition: standard deviation per axis (mm) and OU time constant (s). */
export interface SwayCondition {
  stdMm: { x: number; y: number };
  tauS: number;
  /** Single-leg stance: the mean COP moves under the stance foot. */
  singleLeg?: 'left' | 'right';
}

export type ConditionName = 'eyes-open' | 'eyes-closed' | 'foam' | 'single-leg';

/** Simulator choices: the ordering (open < closed < foam < single leg) is what tests rely on. */
export const SWAY_CONDITIONS: Readonly<Record<ConditionName, SwayCondition>> = {
  'eyes-open': { stdMm: { x: 2.5, y: 3.5 }, tauS: 1.5 },
  'eyes-closed': { stdMm: { x: 3.8, y: 5.2 }, tauS: 1.5 },
  foam: { stdMm: { x: 5, y: 7 }, tauS: 1.2 },
  'single-leg': { stdMm: { x: 6, y: 7 }, tauS: 0.6, singleLeg: 'right' },
};

export type BodyEvent =
  /** Load ramps from 0 to the body mass. Before the first step-on, nobody is on the board. */
  | { type: 'step-on'; startMs: number; durationMs: number }
  /** Load ramps down to 0. */
  | { type: 'step-off'; startMs: number; durationMs: number }
  /** The COP moves to `target` (offset from the mean, mm), holds, and comes back. */
  | {
      type: 'lean';
      startMs: number;
      durationMs: number;
      holdMs: number;
      target: { x: number; y: number };
    }
  /** The share of weight on the right foot ramps to `rightShare` and stays. */
  | { type: 'shift'; startMs: number; durationMs: number; rightShare: number }
  /** Seated with the feet on the board, then standing up over `durationMs`. */
  | { type: 'sit-to-stand'; startMs: number; durationMs: number }
  /** Countermovement, push, flight with zero load, landing peak. */
  | { type: 'jump'; startMs: number; flightMs: number }
  /** From `startMs`, the sway follows another condition (Romberg: eyes open, then closed). */
  | { type: 'condition'; startMs: number; condition: ConditionName };

export interface BodyConfig {
  massKg: number;
  /** Feet centres at x = ±footSpacingMm / 2; default 200 mm. */
  footSpacingMm?: number;
  /** Mean front-back position of the feet, mm; default 0. */
  feetYMm?: number;
  /** Share of the weight on the right foot, 0 to 1; default 0.5. */
  rightShare?: number;
  /** Starting condition; default eyes-open. */
  condition?: ConditionName;
  events?: BodyEvent[];
}

/** One instant of the body model, before sway. */
export interface BodyState {
  /** Total load as a multiple of the body mass. */
  factor: number;
  /** Mean COP, mm, without sway. */
  copMm: { x: number; y: number };
  condition: SwayCondition;
}

const smooth = (u: number) => {
  const c = Math.min(1, Math.max(0, u));
  return c * c * (3 - 2 * c);
};

/** Piecewise-linear envelope through `points` [ms, value]. */
function envelope(t: number, points: readonly (readonly [number, number])[]): number {
  for (let i = 1; i < points.length; i++) {
    const [t0, v0] = points[i - 1] as readonly [number, number];
    const [t1, v1] = points[i] as readonly [number, number];
    if (t <= t1) return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
  }
  /* v8 ignore next -- callers pass t inside the points */
  return points.at(-1)?.[1] ?? 0;
}

/**
 * The body's state at `tMs`, from its configuration alone (no randomness, no sway).
 * `sway`, when given, replaces the condition of the configuration and of its events.
 */
export function bodyStateAt(config: BodyConfig, tMs: number, sway?: SwayCondition): BodyState {
  const events = [...(config.events ?? [])].sort((a, b) => a.startMs - b.startMs);
  const halfFeet = (config.footSpacingMm ?? 200) / 2;
  let share = config.rightShare ?? 0.5;
  let condition = SWAY_CONDITIONS[config.condition ?? 'eyes-open'];
  let factor = events[0]?.type === 'step-on' || events[0]?.type === 'sit-to-stand' ? 0 : 1;
  if (events[0]?.type === 'sit-to-stand') factor = SEATED_FACTOR;
  const lean = { x: 0, y: 0 };
  for (const e of events) {
    if (tMs < e.startMs) break;
    const u = (tMs - e.startMs) / ('durationMs' in e ? e.durationMs : 1);
    switch (e.type) {
      case 'step-on':
        factor = smooth(u);
        break;
      case 'step-off':
        factor = 1 - smooth(u);
        break;
      case 'shift':
        share += (e.rightShare - share) * smooth(u);
        break;
      case 'condition':
        condition = SWAY_CONDITIONS[e.condition];
        break;
      case 'lean': {
        const t = tMs - e.startMs;
        const k =
          t < e.durationMs
            ? smooth(t / e.durationMs)
            : t < e.durationMs + e.holdMs
              ? 1
              : 1 - smooth((t - e.durationMs - e.holdMs) / e.durationMs);
        lean.x = e.target.x * k;
        lean.y = e.target.y * k;
        break;
      }
      case 'sit-to-stand': {
        // Seated 25 % on the feet, trunk lean forward, rise with a 15 % peak, then stand.
        const d = e.durationMs;
        factor = envelope(Math.min(tMs - e.startMs, d), [
          [0, SEATED_FACTOR],
          [0.35 * d, SEATED_FACTOR + 0.1],
          [0.6 * d, 1.15],
          [d, 1],
        ]);
        lean.y = 30 * Math.sin(Math.PI * Math.min(1, (tMs - e.startMs) / (0.7 * d)));
        break;
      }
      case 'jump': {
        const t = tMs - e.startMs;
        const f = e.flightMs;
        factor =
          t >= 1150 + f
            ? 1
            : envelope(t, [
                [0, 1],
                [300, 0.6], // countermovement
                [450, 1.8], // push
                [500, 0], // take-off
                [500 + f, 0], // flight
                [550 + f, 3], // landing peak
                [950 + f, 1.1],
                [1150 + f, 1],
              ]);
        break;
      }
    }
  }
  if (sway !== undefined) condition = sway;
  const x =
    condition.singleLeg === undefined
      ? (2 * share - 1) * halfFeet
      : halfFeet * (condition.singleLeg === 'right' ? 1 : -1);
  return {
    factor,
    copMm: { x: x + lean.x, y: (config.feetYMm ?? 0) + lean.y },
    condition,
  };
}

const SEATED_FACTOR = 0.25;

/** Loads (kg) on TR, BR, TL, BL for a total and a COP (inverse of spec §6.4, bilinear). */
export function loadsFor(
  totalKg: number,
  copMm: { x: number; y: number },
  geometry: BoardGeometry = DEFAULT_GEOMETRY,
): Quad<number> {
  const u = Math.min(1, Math.max(-1, copMm.x / (geometry.lengthMm / 2)));
  const v = Math.min(1, Math.max(-1, copMm.y / (geometry.widthMm / 2)));
  const q = totalKg / 4;
  return [
    q * (1 + u) * (1 + v),
    q * (1 + u) * (1 - v),
    q * (1 - u) * (1 + v),
    q * (1 - u) * (1 - v),
  ];
}

export interface BodySimulatorOptions {
  scheduler: Scheduler;
  /** Receives the sensor loads at every step, e.g. `(kg) => board.setLoad(kg)`. */
  setLoad: (kg: Quad<number>) => void;
  body: BodyConfig;
  seed?: number;
  /** Integration step, ms; default 2 (faster than any PRT-15 interval cluster). */
  stepMs?: number;
  geometry?: BoardGeometry;
}

/** Body settings a running `BodySimulator` can change (#105). */
export type BodyUpdate = Partial<
  Pick<BodyConfig, 'massKg' | 'footSpacingMm' | 'feetYMm' | 'rightShare'>
>;

/** What the control panel shows of a running `BodySimulator`. */
export interface BodyControlState {
  massKg: number;
  rightShare: number;
  copOffsetMm: { x: number; y: number };
  /** The sway in force now: the override, or the condition from the configuration. */
  sway: SwayCondition;
  /** Some load is on the board now. */
  onBoard: boolean;
}

const DEFAULT_STEP_MS = 800;

/**
 * Runs the body model on the scheduler and feeds the loads to a board. Seeded.
 *
 * Live controls (#105) take effect from the next step. They never restart the
 * sway process or its random stream, so the same seed and the same calls at the
 * same virtual times give the same loads.
 */
export class BodySimulator {
  readonly #o: BodySimulatorOptions;
  readonly #prng: Prng;
  readonly #stepMs: number;
  #body: BodyConfig;
  #swayOverride: SwayCondition | null = null;
  #copOffset = { x: 0, y: 0 };
  /** Live step on and off: a multiplier on the load, ramping between 0 and 1. */
  #presence = { from: 1, to: 1, startMs: 0, durationMs: 1 };
  #t0 = 0;
  #timer: unknown = null;
  #sway = { x: 0, y: 0 };
  #loads: Quad<number> = [0, 0, 0, 0];
  #cop = { x: 0, y: 0 };

  constructor(options: BodySimulatorOptions) {
    this.#o = options;
    this.#body = { ...options.body };
    this.#prng = createPrng(options.seed ?? 1);
    this.#stepMs = options.stepMs ?? 2;
  }

  /** Time since start, ms. */
  get elapsedMs(): number {
    return this.#o.scheduler.now() - this.#t0;
  }

  /** The loads last sent, TR, BR, TL, BL (kg). */
  get loads(): Quad<number> {
    return [...this.#loads];
  }

  /** The COP last sent, with sway, mm. */
  get copMm(): { x: number; y: number } {
    return { ...this.#cop };
  }

  get state(): BodyControlState {
    return {
      massKg: this.#body.massKg,
      rightShare: this.#body.rightShare ?? 0.5,
      copOffsetMm: { ...this.#copOffset },
      sway: this.#state().condition,
      onBoard: this.#loads.some((kg) => kg > 0),
    };
  }

  /** Changes the body from the next step. Events already scheduled keep their times. */
  update(patch: BodyUpdate): void {
    const { massKg, rightShare, footSpacingMm, feetYMm } = patch;
    if (massKg !== undefined && !(Number.isFinite(massKg) && massKg >= 0))
      throw new RangeError(`massKg must be ≥ 0, got ${String(massKg)}`);
    if (rightShare !== undefined && !(rightShare >= 0 && rightShare <= 1))
      throw new RangeError(`rightShare must be in [0, 1], got ${String(rightShare)}`);
    if (footSpacingMm !== undefined && !(Number.isFinite(footSpacingMm) && footSpacingMm >= 0))
      throw new RangeError(`footSpacingMm must be ≥ 0, got ${String(footSpacingMm)}`);
    if (feetYMm !== undefined && !Number.isFinite(feetYMm))
      throw new RangeError(`feetYMm must be finite, got ${String(feetYMm)}`);
    this.#body = { ...this.#body, ...patch };
  }

  /**
   * Overrides the sway: a named condition or custom values. It wins over the
   * configuration and its `condition` events until called with null.
   */
  setSway(sway: ConditionName | SwayCondition | null): void {
    if (sway === null || typeof sway === 'string') {
      this.#swayOverride = sway === null ? null : SWAY_CONDITIONS[sway];
      return;
    }
    const { stdMm, tauS } = sway;
    if (!(stdMm.x >= 0 && stdMm.y >= 0 && tauS > 0))
      throw new RangeError('sway needs stdMm ≥ 0 and tauS > 0');
    this.#swayOverride = { ...sway, stdMm: { ...stdMm } };
  }

  /** A held offset added to the mean COP, mm. `{ x: 0, y: 0 }` clears it. */
  setCopOffset(offsetMm: { x: number; y: number }): void {
    if (!Number.isFinite(offsetMm.x) || !Number.isFinite(offsetMm.y))
      throw new RangeError('the COP offset must be finite');
    this.#copOffset = { ...offsetMm };
  }

  /** The load ramps up to the body mass from now. Scripted events still apply. */
  stepOn(durationMs = DEFAULT_STEP_MS): void {
    this.#rampPresence(1, durationMs);
  }

  /** The load ramps down to zero from now. */
  stepOff(durationMs = DEFAULT_STEP_MS): void {
    this.#rampPresence(0, durationMs);
  }

  /**
   * Starts, or restarts, from time 0. A restart resets the stepOn/stepOff ramp
   * (the body is on the board again) but keeps `update`, `setSway` and `setCopOffset`.
   */
  start(): void {
    this.stop();
    this.#t0 = this.#o.scheduler.now();
    this.#presence = { from: 1, to: 1, startMs: 0, durationMs: 1 };
    const c = this.#state().condition;
    // Start from the stationary distribution, so the first seconds are not special.
    this.#sway = { x: c.stdMm.x * this.#prng.normal(), y: c.stdMm.y * this.#prng.normal() };
    this.#step();
  }

  stop(): void {
    if (this.#timer !== null) this.#o.scheduler.clearTimeout(this.#timer);
    this.#timer = null;
  }

  #rampPresence(to: number, durationMs: number): void {
    if (!(Number.isFinite(durationMs) && durationMs > 0))
      throw new RangeError(`durationMs must be > 0, got ${String(durationMs)}`);
    const now = this.elapsedMs;
    this.#presence = { from: this.#presenceAt(now), to, startMs: now, durationMs };
  }

  #presenceAt(t: number): number {
    const p = this.#presence;
    return p.from + (p.to - p.from) * smooth((t - p.startMs) / p.durationMs);
  }

  #state(): BodyState {
    return bodyStateAt(this.#body, this.elapsedMs, this.#swayOverride ?? undefined);
  }

  #step(): void {
    const state = this.#state();
    const { stdMm, tauS } = state.condition;
    // Exact OU update over one step: x ← a·x + σ·√(1 − a²)·N(0, 1).
    const a = Math.exp(-this.#stepMs / 1000 / tauS);
    const k = Math.sqrt(1 - a * a);
    this.#sway = {
      x: a * this.#sway.x + stdMm.x * k * this.#prng.normal(),
      y: a * this.#sway.y + stdMm.y * k * this.#prng.normal(),
    };
    this.#cop = {
      x: state.copMm.x + this.#copOffset.x + this.#sway.x,
      y: state.copMm.y + this.#copOffset.y + this.#sway.y,
    };
    const factor = state.factor * this.#presenceAt(this.elapsedMs);
    this.#loads = loadsFor(this.#body.massKg * factor, this.#cop, this.#o.geometry);
    this.#o.setLoad(this.#loads);
    this.#timer = this.#o.scheduler.setTimeout(() => {
      this.#step();
    }, this.#stepMs);
  }
}
