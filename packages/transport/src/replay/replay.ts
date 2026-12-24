/**
 * `replay` Transport adapter (spec §6.3, §9 level 3): plays the input reports
 * of a `.blrec` recording through the Transport contract, at real time or
 * accelerated. Output reports sent by the host are kept in `sent`, never
 * answered: a replay does not react to the host.
 */
import type { Blrec, BlrecRecord } from '../blrec/blrec.ts';
import type {
  RawReport,
  Transport,
  TransportInfo,
  TransportKind,
  TransportState,
} from '../contract.ts';
import { realScheduler, type Scheduler } from '../scheduler.ts';

export type ReplayErrorCode =
  'invalid-option' | 'aborted' | 'already-open' | 'closed' | 'not-open' | 'invalid-report';

export class ReplayError extends Error {
  override readonly name = 'ReplayError';
  readonly code: ReplayErrorCode;

  constructor(code: ReplayErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface ReplayOptions {
  /** Playback speed: 1 = real time, 10 = ten times faster, Infinity = as fast as possible. Default 1. */
  speed?: number;
  /** Time source. Default: the real clock. Tests pass a `VirtualScheduler`. */
  scheduler?: Scheduler;
}

export interface SentReport {
  bytes: Uint8Array;
  /** Scheduler time (ms) when the host sent it. */
  atMs: number;
}

/**
 * Which clock the recorded timestamps came from. `.blrec` v1 has no per-report
 * clock field, so it is derived from the header's transport (ADR-003).
 */
export function clockOfTransport(kind: TransportKind): RawReport['clock'] {
  switch (kind) {
    case 'link-serial':
    case 'link-webserial':
      return 'link';
    case 'bt-hid':
      return 'native';
    case 'sim':
    case 'replay':
    case 'webhid':
      return 'js';
  }
}

function checkSpeed(speed: number): number {
  if (Number.isNaN(speed) || speed <= 0) {
    throw new ReplayError('invalid-option', `speed must be > 0 (got ${String(speed)})`);
  }
  return speed;
}

type Phase = 'idle' | 'playing' | 'ended' | 'closed';

export class ReplayTransport implements Transport {
  readonly kind = 'replay';
  readonly info: TransportInfo;
  readonly recording: Blrec;

  readonly #inputs: readonly BlrecRecord[];
  readonly #t0: number;
  readonly #clock: RawReport['clock'];
  readonly #durationUs: number;
  #speed: number;
  readonly #scheduler: Scheduler;
  readonly #reportListeners = new Set<(r: RawReport) => void>();
  readonly #stateListeners = new Set<(s: TransportState) => void>();
  readonly #sent: SentReport[] = [];
  #phase: Phase = 'idle';
  #next = 0;
  /** Playback runs from `#anchorUs` (recording time) at `#anchorMs` (scheduler time). */
  #anchorMs = 0;
  #anchorUs = 0;
  #paused = false;
  #timer: unknown;
  #detachAbort: (() => void) | undefined;

  constructor(recording: Blrec, options: ReplayOptions = {}) {
    this.#speed = checkSpeed(options.speed ?? 1);
    this.#scheduler = options.scheduler ?? realScheduler;
    this.recording = recording;
    this.#inputs = recording.records.filter((r) => r.dir === 'in');
    this.#t0 = recording.records[0]?.t ?? 0;
    this.#anchorUs = this.#t0;
    this.#durationUs = (this.#inputs.at(-1)?.t ?? this.#t0) - this.#t0;
    this.#clock = clockOfTransport(recording.header.transport);
    const address = recording.header.device.address;
    this.info =
      address === undefined ? { adapter: 'Replay' } : { adapter: 'Replay', boardAddress: address };
  }

  /** Output reports the host sent, in order. */
  get sent(): readonly SentReport[] {
    return this.#sent;
  }

  get speed(): number {
    return this.#speed;
  }

  get paused(): boolean {
    return this.#paused;
  }

  /** Length of the recording, up to its last input report. */
  get durationMs(): number {
    return this.#durationUs / 1000;
  }

  /** Position in the recording, from 0 to `durationMs`. */
  get positionMs(): number {
    return (this.#positionUs() - this.#t0) / 1000;
  }

  pause(): void {
    if (this.#phase !== 'playing' || this.#paused) return;
    this.#anchor();
    this.#paused = true;
    this.#clearTimer();
  }

  resume(): void {
    if (this.#phase !== 'playing' || !this.#paused) return;
    this.#anchorMs = this.#scheduler.now();
    this.#paused = false;
    this.#scheduleNext();
  }

  /** Takes effect at once, from the current position. */
  setSpeed(speed: number): void {
    checkSpeed(speed);
    if (this.#phase === 'playing' && !this.#paused) {
      this.#anchor();
      this.#speed = speed;
      this.#clearTimer();
      this.#scheduleNext();
    } else {
      this.#speed = speed;
    }
  }

  open(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted === true)
      return Promise.reject(new ReplayError('aborted', 'open was aborted'));
    if (this.#phase === 'closed')
      return Promise.reject(new ReplayError('closed', 'this replay was closed'));
    if (this.#phase !== 'idle')
      return Promise.reject(new ReplayError('already-open', 'already open'));

    if (signal !== undefined) {
      const onAbort = () => void this.close();
      signal.addEventListener('abort', onAbort, { once: true });
      this.#detachAbort = () => {
        signal.removeEventListener('abort', onAbort);
      };
    }
    this.#emitState('connecting');
    this.#phase = 'playing';
    this.#emitState('connected');
    this.#anchorMs = this.#scheduler.now();
    this.#scheduleNext();
    return Promise.resolve();
  }

  close(): Promise<void> {
    const wasPlaying = this.#phase === 'playing';
    this.#stop('closed');
    if (wasPlaying) this.#emitState('disconnected');
    return Promise.resolve();
  }

  send(bytes: Uint8Array): Promise<void> {
    if (this.#phase !== 'playing')
      return Promise.reject(new ReplayError('not-open', 'not connected'));
    if (bytes.length === 0) {
      return Promise.reject(
        new ReplayError('invalid-report', 'an output report has at least its report ID'),
      );
    }
    this.#sent.push({ bytes: bytes.slice(), atMs: this.#scheduler.now() });
    return Promise.resolve();
  }

  onReport(listener: (r: RawReport) => void): () => void {
    this.#reportListeners.add(listener);
    return () => this.#reportListeners.delete(listener);
  }

  onState(listener: (s: TransportState) => void): () => void {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }

  #positionUs(): number {
    if (this.#phase === 'ended') return this.#t0 + this.#durationUs;
    if (this.#phase !== 'playing' || this.#paused) return this.#anchorUs;
    // As fast as possible: the position is the last report delivered.
    if (this.#speed === Number.POSITIVE_INFINITY) {
      return this.#inputs[this.#next - 1]?.t ?? this.#anchorUs;
    }
    const at = this.#anchorUs + (this.#scheduler.now() - this.#anchorMs) * 1000 * this.#speed;
    return Math.min(at, this.#t0 + this.#durationUs);
  }

  #anchor(): void {
    this.#anchorUs = this.#positionUs();
    this.#anchorMs = this.#scheduler.now();
  }

  #clearTimer(): void {
    if (this.#timer !== undefined) this.#scheduler.clearTimeout(this.#timer);
    this.#timer = undefined;
  }

  #scheduleNext(): void {
    const record = this.#inputs[this.#next];
    if (record === undefined) {
      this.#timer = this.#scheduler.setTimeout(() => {
        this.#stop('ended');
        this.#emitState('disconnected');
      }, 0);
      return;
    }
    const target = this.#anchorMs + (record.t - this.#anchorUs) / 1000 / this.#speed;
    this.#timer = this.#scheduler.setTimeout(
      () => {
        this.#emitReport(record);
        this.#next++;
        if (this.#next < this.#inputs.length) {
          this.#scheduleNext();
        } else {
          this.#stop('ended');
          this.#emitState('disconnected');
        }
      },
      Math.max(0, target - this.#scheduler.now()),
    );
  }

  #stop(phase: Phase): void {
    if (this.#phase === 'playing') this.#anchor();
    this.#clearTimer();
    this.#detachAbort?.();
    this.#detachAbort = undefined;
    if (this.#phase === 'playing' || this.#phase === 'idle' || phase === 'closed')
      this.#phase = phase;
  }

  #emitReport(record: BlrecRecord): void {
    for (const listener of [...this.#reportListeners]) {
      deliver(() => {
        listener({ bytes: record.bytes.slice(), tUs: record.t, clock: this.#clock });
      });
    }
  }

  #emitState(state: TransportState): void {
    for (const listener of [...this.#stateListeners]) {
      deliver(() => {
        listener(state);
      });
    }
  }
}

/** A throwing listener must not stop playback or starve the others: rethrow later. */
function deliver(call: () => void): void {
  try {
    call();
  } catch (error) {
    queueMicrotask(() => {
      throw error;
    });
  }
}
