/**
 * The `sim` Transport adapter (spec §6.3): the virtual board behind the same
 * contract as every real path (CLAUDE.md, invariant 1). It lives in
 * packages/simulator, next to the board it drives, so that packages/transport
 * does not depend on the simulator.
 */
import {
  realScheduler,
  type RawReport,
  type Scheduler,
  type Transport,
  type TransportInfo,
  type TransportState,
} from '@balancelab/transport';
import type { BoardProfile } from './profile.ts';
import { VirtualBoard } from './virtual-board.ts';

export type SimTransportErrorCode = 'aborted' | 'not-open' | 'already-open';

export class SimTransportError extends Error {
  override readonly name = 'SimTransportError';
  readonly code: SimTransportErrorCode;
  constructor(code: SimTransportErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export interface SimTransportOptions {
  /** Default: the real clock. Tests pass a VirtualScheduler. */
  scheduler?: Scheduler;
  profile?: Partial<BoardProfile>;
  seed?: number;
}

export class SimTransport implements Transport {
  readonly kind = 'sim' as const;
  readonly info: TransportInfo;
  readonly board: VirtualBoard;
  readonly #reportListeners = new Set<(r: RawReport) => void>();
  readonly #stateListeners = new Set<(s: TransportState) => void>();
  #state: TransportState = 'idle';

  constructor(options: SimTransportOptions = {}) {
    const board = new VirtualBoard({
      scheduler: options.scheduler ?? realScheduler,
      ...(options.profile === undefined ? {} : { profile: options.profile }),
      ...(options.seed === undefined ? {} : { seed: options.seed }),
    });
    this.board = board;
    this.info = { adapter: 'Simulator', boardAddress: board.profile.address };
    board.onReport((bytes, tUs) => {
      if (this.#state !== 'connected') return;
      const report: RawReport = { bytes, tUs, clock: 'js' };
      for (const l of [...this.#reportListeners]) l(report);
    });
    board.onPowerOff((reason) => {
      if (reason === 'idle') this.#setState('disconnected');
    });
  }

  get state(): TransportState {
    return this.#state;
  }

  open(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted === true) {
      return Promise.reject(new SimTransportError('aborted', 'open was aborted'));
    }
    if (this.#state === 'connecting' || this.#state === 'connected') {
      return Promise.reject(new SimTransportError('already-open', 'the simulator is already open'));
    }
    this.#setState('connecting');
    this.board.powerOn();
    this.#setState('connected');
    return Promise.resolve();
  }

  close(): Promise<void> {
    if (this.#state === 'connecting' || this.#state === 'connected') {
      this.#setState('disconnected');
      this.board.powerOff('host');
    }
    return Promise.resolve();
  }

  send(bytes: Uint8Array): Promise<void> {
    if (this.#state !== 'connected') {
      return Promise.reject(new SimTransportError('not-open', 'send before open or after close'));
    }
    this.board.receive(bytes);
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

  #setState(s: TransportState): void {
    this.#state = s;
    for (const l of [...this.#stateListeners]) l(s);
  }
}
