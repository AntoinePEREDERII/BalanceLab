/**
 * Interval and packet-loss statistics (spec §11, "Irregular timing").
 * Sampling is irregular (PRT-15), so the loss estimate is indicative: a gap
 * counts as ⌊gap / median⌋ − 1 missing reports, using the median interval
 * seen so far.
 */
export interface SessionStats {
  frames: number;
  /** Intervals longer than the gap threshold. */
  gaps: number;
  meanIntervalMs: number | null;
  maxIntervalMs: number | null;
  /** Estimated missing reports, from the gaps. */
  estimatedLost: number;
  /** estimatedLost / (frames + estimatedLost), 0 when nothing is known. */
  lossRate: number;
  reconnects: number;
}

/** Interval bins for the running median: 0.5 ms up to 100 ms. */
const BIN_MS = 0.5;
const BINS = 200;

export class IntervalStats {
  #frames = 0;
  #intervals = 0;
  #sum = 0;
  #max: number | null = null;
  #gaps = 0;
  #lost = 0;
  readonly #histogram = new Uint32Array(BINS);

  /** One frame; `dtMs` is the interval since the previous frame, null for the first. */
  frame(dtMs: number | null, gapMs: number): void {
    this.#frames++;
    if (dtMs === null) return;
    this.#intervals++;
    this.#sum += dtMs;
    this.#max = this.#max === null ? dtMs : Math.max(this.#max, dtMs);
    if (dtMs > gapMs) {
      this.#gaps++;
      const median = this.#median();
      if (median !== null) this.#lost += Math.max(0, Math.floor(dtMs / median) - 1);
      return; // gaps stay out of the median
    }
    const bin = Math.min(BINS - 1, Math.floor(dtMs / BIN_MS));
    this.#histogram[bin] = (this.#histogram[bin] ?? 0) + 1;
  }

  #median(): number | null {
    const total = this.#histogram.reduce((a, b) => a + b, 0);
    if (total === 0) return null;
    let seen = 0;
    for (let i = 0; i < BINS; i++) {
      seen += this.#histogram[i] ?? 0;
      if (seen * 2 >= total) return (i + 0.5) * BIN_MS;
    }
    /* v8 ignore next -- the loop always returns */
    return null;
  }

  snapshot(): Omit<SessionStats, 'reconnects'> {
    const known = this.#frames + this.#lost;
    return {
      frames: this.#frames,
      gaps: this.#gaps,
      meanIntervalMs: this.#intervals === 0 ? null : this.#sum / this.#intervals,
      maxIntervalMs: this.#max,
      estimatedLost: this.#lost,
      lossRate: known === 0 ? 0 : this.#lost / known,
    };
  }
}
