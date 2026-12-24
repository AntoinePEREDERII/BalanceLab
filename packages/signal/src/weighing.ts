/**
 * Stable weighing (MES-02, spec §10.2): occupancy, stability lock, tare and an
 * optional per-board correction. The method is documented in
 * docs/clinical/methods.md.
 *
 * Statistics use the samples as they arrive. Sampling is irregular (PRT-15),
 * so windows are measured in time, never in samples, and nothing is
 * interpolated.
 */
import type { Frame, Quad } from '@balancelab/device';
import type { QualityFlag } from './quality.ts';

export interface WeighingOptions {
  /** Someone is on the board above this net weight (spec §10.2). */
  occupancyKg: number;
  /** Length of the rolling window, ms (spec §10.2). */
  windowMs: number;
  /** The weight locks when the window's standard deviation is below this (spec §10.2). */
  stableSdKg: number;
  /** A locked weight unlocks when the window's standard deviation exceeds this. */
  unlockSdKg: number;
  /** … or when the window's mean is further than this from the locked value (slow drift). */
  unlockDeltaKg: number;
  /** A longer interval between frames restarts the window. Shorter gaps only mark it `noisy`. */
  maxGapMs: number;
  /** Fewer samples than this in a window never lock. */
  minSamples: number;
  /** Per-board factor from a known-weight check, see `correctionFactor`. */
  correction: number;
}

/** Occupancy, window and lock threshold come from spec §10.2; the others are our choices. */
export const DEFAULT_WEIGHING: Readonly<WeighingOptions> = {
  occupancyKg: 5,
  windowMs: 1000,
  stableSdKg: 0.1,
  unlockSdKg: 0.2,
  unlockDeltaKg: 0.3,
  maxGapMs: 200,
  minSamples: 20,
  correction: 1,
};

export interface LockedWeight {
  /** Mean of the stable window. */
  kg: number;
  /** Standard deviation of that window. */
  sdKg: number;
  quality: QualityFlag;
  /** Time of the frame that locked the weight. */
  tUs: number;
}

export interface WeighingState {
  phase: 'empty' | 'measuring' | 'locked';
  /** Latest net weight: tare subtracted, correction applied. */
  currentKg: number;
  /** Latest net value per sensor. */
  sensorsKg: Quad<number>;
  /** Standard deviation of the rolling window; null until it is full. */
  sdKg: number | null;
  /** Set exactly when `phase` is `locked`. */
  locked: LockedWeight | null;
  /** The board is empty and stable: `tare()` would succeed. */
  canTare: boolean;
}

interface Sample {
  tUs: number;
  gross: Quad<number>;
  netKg: number;
  flags: Frame['flags'];
}

const NO_TARE: Readonly<Quad<number>> = [0, 0, 0, 0];
const MIN_CORRECTION = 0.8;
const MAX_CORRECTION = 1.2;

function checkCorrection(factor: number): number {
  if (!(factor >= MIN_CORRECTION && factor <= MAX_CORRECTION)) {
    throw new RangeError(
      `correction factor ${String(factor)} is outside ${String(MIN_CORRECTION)}–${String(MAX_CORRECTION)}`,
    );
  }
  return factor;
}

/** Per-board correction from a known mass and the uncorrected net weight the board gave for it. */
export function correctionFactor(knownKg: number, boardKg: number): number {
  return checkCorrection(knownKg / boardKg);
}

/** International avoirdupois pound: exactly 0.45359237 kg. */
export function kgToLb(kg: number): number {
  return kg / 0.45359237;
}

const sum = (q: Readonly<Quad<number>>): number => q[0] + q[1] + q[2] + q[3];

const meanOf = (values: readonly number[]): number =>
  values.reduce((a, b) => a + b, 0) / values.length;

/** Sample standard deviation (n − 1). */
function sdOf(values: readonly number[], mean: number): number {
  return Math.sqrt(values.reduce((a, v) => a + (v - mean) ** 2, 0) / (values.length - 1));
}

/** Spec §10.5: one flag per result, the most serious one seen in the window. */
function windowQuality(window: readonly Sample[]): QualityFlag {
  const seen = (flag: keyof Frame['flags']) => window.some((s) => s.flags[flag] === true);
  if (seen('overload')) return 'overload';
  if (seen('clamped')) return 'clipped';
  if (seen('lowBattery')) return 'low-battery';
  if (seen('gapBefore')) return 'noisy';
  return 'complete';
}

/** Push every Frame of a session; read the weighing state it returns. */
export class WeighingMonitor {
  readonly #options: WeighingOptions;
  #tare: Quad<number> = [...NO_TARE];
  #window: Sample[] = [];
  /** First frame since the last restart; the window is full `windowMs` later. */
  #startUs = 0;
  #occupied = false;
  #locked: LockedWeight | null = null;
  #canTare = false;

  constructor(options: Partial<WeighingOptions> = {}) {
    this.#options = { ...DEFAULT_WEIGHING, ...options };
    checkCorrection(this.#options.correction);
  }

  /** The offset per sensor removed from every reading. */
  get tareKg(): Quad<number> {
    return [...this.#tare];
  }

  push(frame: Frame): WeighingState {
    const o = this.#options;
    const sensorsKg = frame.kg.map(
      (kg, i) => (kg - (this.#tare[i] ?? 0)) * o.correction,
    ) as Quad<number>;
    const currentKg = sum(sensorsKg);
    const occupied = currentKg > o.occupancyKg;

    const previous = this.#window.at(-1);
    const dtMs = previous === undefined ? 0 : (frame.tUs - previous.tUs) / 1000;
    if (occupied !== this.#occupied || dtMs < 0 || dtMs > o.maxGapMs) this.reset();
    this.#occupied = occupied;

    let flags = frame.flags;
    if (this.#window.length === 0) {
      this.#startUs = frame.tUs;
      flags = { ...flags, gapBefore: false }; // that gap is before the window
    }
    this.#window.push({ tUs: frame.tUs, gross: frame.kg, netKg: currentKg, flags });
    const oldestUs = frame.tUs - o.windowMs * 1000;
    this.#window.splice(
      0,
      this.#window.findIndex((s) => s.tUs >= oldestUs),
    );

    const sdKg = this.#update(frame.tUs);
    return {
      phase: !occupied ? 'empty' : this.#locked === null ? 'measuring' : 'locked',
      currentKg,
      sensorsKg,
      sdKg,
      locked: this.#locked,
      canTare: this.#canTare,
    };
  }

  /** Locks, unlocks and refreshes `canTare`. Returns the window's SD, or null until it is full. */
  #update(tUs: number): number | null {
    const o = this.#options;
    this.#canTare = false;
    if (tUs - this.#startUs < o.windowMs * 1000) return null;
    // Too few samples to lock, but a locked weight must still see a movement.
    if (this.#window.length < (this.#locked === null ? o.minSamples : 2)) return null;
    const net = this.#window.map((s) => s.netKg);
    const mean = meanOf(net);
    const sdKg = sdOf(net, mean);
    if (!this.#occupied) {
      const grossKg = meanOf(this.#window.map((s) => sum(s.gross)));
      this.#canTare = sdKg < o.stableSdKg && Math.abs(grossKg) <= o.occupancyKg;
    } else if (this.#locked === null) {
      if (sdKg < o.stableSdKg) {
        this.#locked = { kg: mean, sdKg, quality: windowQuality(this.#window), tUs };
      }
    } else if (sdKg > o.unlockSdKg || Math.abs(mean - this.#locked.kg) > o.unlockDeltaKg) {
      this.#locked = null;
    }
    return sdKg;
  }

  /**
   * Zeroes the board on the mean of the current window. Returns false, and
   * changes nothing, unless the board is empty and stable (`canTare`).
   */
  tare(): boolean {
    if (!this.#canTare) return false;
    this.#tare = NO_TARE.map((_, i) =>
      meanOf(this.#window.map((s) => s.gross[i] ?? 0)),
    ) as Quad<number>;
    this.reset();
    return true;
  }

  clearTare(): void {
    this.#tare = [...NO_TARE];
    this.reset();
  }

  /** Restarts the window and drops the lock, for example on a new session. Keeps the tare. */
  reset(): void {
    this.#window = [];
    this.#locked = null;
    this.#canTare = false;
  }
}
