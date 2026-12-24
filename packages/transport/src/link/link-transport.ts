/**
 * The `link-serial` and `link-webserial` Transport adapters (spec §6.3, §7.2): a
 * board behind a BalanceLab Link. Both are this class; they differ only in the
 * port (the desktop app's native serial layer, or Web Serial in Chrome and Edge).
 *
 * `open` runs the Link handshake and version gate, then connects the board:
 * CONNECT to `boardAddress`, or, without one, waits until a paired board connects
 * to the Link by itself. Input reports carry the Link clock (`clock: 'link'`).
 * When the board drops, the state goes to `disconnected` and the port stays open,
 * so a new `open` reconnects quickly; when the Link is unplugged, `lastError` says
 * so and a new `open` reopens the port.
 */
import type { BtAddress, PairingMode } from '@balancelab/link-protocol';
import type { RawReport, Transport, TransportInfo, TransportState } from '../contract.ts';
import type { LinkPort } from './link-port.ts';
import { LinkError, LinkSession, type LinkSessionOptions } from './link-session.ts';

export interface LinkTransportOptions extends LinkSessionOptions {
  kind: 'link-serial' | 'link-webserial';
  port: LinkPort;
  /** Board to connect. Without it, `open` waits for a paired board to connect by itself. */
  boardAddress?: BtAddress;
  /**
   * PIN rule for CONNECT. Default `host-pin`, the permanent pairing of the SYNC button
   * (PRT-14, `verify`: both rules stay selectable). A bonded board needs no PIN.
   */
  pairing?: PairingMode;
  /** CONNECT timeout. Default 30 s. */
  connectTimeoutMs?: number;
  /** Operating system, for `info`. */
  os?: string;
}

type Phase = 'idle' | 'opening' | 'open' | 'dropped' | 'closed';

export class LinkTransport implements Transport {
  readonly kind: 'link-serial' | 'link-webserial';
  readonly info: TransportInfo;
  /** The Link session, for diagnostics and for scanning before a board is chosen. */
  readonly session: LinkSession;

  readonly #boardAddress: BtAddress | undefined;
  readonly #pairing: PairingMode;
  readonly #connectTimeoutMs: number;
  readonly #reportListeners = new Set<(r: RawReport) => void>();
  readonly #stateListeners = new Set<(s: TransportState) => void>();
  #phase: Phase = 'idle';
  #board: BtAddress | null = null;
  #lastError: LinkError | undefined;
  #detachAbort: (() => void) | undefined;

  constructor(options: LinkTransportOptions) {
    this.kind = options.kind;
    this.session = new LinkSession(options.port, options);
    this.#boardAddress = options.boardAddress?.toLowerCase();
    this.#pairing = options.pairing ?? 'host-pin';
    this.#connectTimeoutMs = options.connectTimeoutMs ?? 30_000;
    this.info = {
      adapter:
        options.kind === 'link-webserial' ? 'BalanceLab Link (Web Serial)' : 'BalanceLab Link',
      ...(options.os === undefined ? {} : { os: options.os }),
      ...(this.#boardAddress === undefined ? {} : { boardAddress: this.#boardAddress }),
    };
    this.session.onReport((report, tUs) => {
      this.#onReport(report, tUs);
    });
    this.session.onLinkState((m) => {
      if (m.state === 'disconnected' && m.address === this.#board) this.#drop();
    });
    this.session.onLost((error) => {
      this.#lastError = error;
      this.#drop();
    });
  }

  /** Why the last open failed or the last connection dropped. */
  get lastError(): LinkError | undefined {
    return this.#lastError;
  }

  async open(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted === true) throw new LinkError('aborted', 'open was aborted');
    if (this.#phase === 'closed') throw new LinkError('closed', 'this transport was closed');
    if (this.#phase === 'opening' || this.#phase === 'open')
      throw new LinkError('already-started', 'already open');
    this.#phase = 'opening';
    this.#emitState('connecting');
    try {
      if (!this.session.ready) {
        await this.session.start(signal);
        const firmware = this.session.firmwareVersion;
        if (firmware !== undefined) this.info.firmwareVersion = firmware;
      }
      const options = {
        ...(signal === undefined ? {} : { signal }),
        timeoutMs: this.#connectTimeoutMs,
      };
      if (this.#boardAddress === undefined) {
        this.#board = await this.session.waitForBoard(signal === undefined ? {} : { signal });
        this.info.boardAddress = this.#board;
      } else {
        await this.session.connect(this.#boardAddress, this.#pairing, options);
        this.#board = this.#boardAddress;
      }
    } catch (error) {
      const linkError =
        error instanceof LinkError ? error : new LinkError('port', String(error), { cause: error });
      if (this.#currentPhase() === 'opening') {
        this.#phase = 'dropped';
        this.#lastError = linkError;
        if (linkError.kind === 'aborted') {
          this.#emitState('disconnected');
        } else {
          this.#emitState('error');
        }
      }
      throw linkError;
    }
    if (this.#currentPhase() !== 'opening') throw new LinkError('closed', 'closed while opening');
    this.#phase = 'open';
    this.#lastError = undefined;
    if (signal !== undefined) {
      const onAbort = () => void this.close();
      signal.addEventListener('abort', onAbort, { once: true });
      this.#detachAbort = () => {
        signal.removeEventListener('abort', onAbort);
      };
    }
    this.#emitState('connected');
  }

  async close(): Promise<void> {
    if (this.#phase === 'closed') return;
    const wasLive = this.#phase === 'open' || this.#phase === 'opening';
    this.#phase = 'closed';
    this.#detachAbort?.();
    this.#detachAbort = undefined;
    this.#board = null;
    if (wasLive) this.#emitState('disconnected');
    await this.session.close();
  }

  async send(bytes: Uint8Array): Promise<void> {
    if (this.#phase !== 'open') throw new LinkError('not-ready', 'not connected');
    if (bytes.length === 0)
      throw new LinkError('link', 'an output report has at least its report ID');
    await this.session.sendReport(bytes);
  }

  onReport(listener: (r: RawReport) => void): () => void {
    this.#reportListeners.add(listener);
    return () => this.#reportListeners.delete(listener);
  }

  onState(listener: (s: TransportState) => void): () => void {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }

  #onReport(report: Uint8Array, tUs: bigint): void {
    if (this.#phase !== 'open' || report.length === 0) return;
    const r: RawReport = { bytes: report.slice(), tUs: Number(tUs), clock: 'link' };
    for (const listener of [...this.#reportListeners]) {
      deliver(() => {
        listener({ ...r, bytes: r.bytes.slice() });
      });
    }
  }

  #drop(): void {
    if (this.#phase !== 'open') return;
    this.#phase = 'dropped';
    this.#board = null;
    this.#detachAbort?.();
    this.#detachAbort = undefined;
    this.#emitState('disconnected');
  }

  #emitState(state: TransportState): void {
    for (const listener of [...this.#stateListeners]) {
      deliver(() => {
        listener(state);
      });
    }
  }

  /** The phase, read through a call so that checks after an `await` are not narrowed away. */
  #currentPhase(): Phase {
    return this.#phase;
  }
}

/** A throwing listener must not starve the others: rethrow later. */
function deliver(call: () => void): void {
  try {
    call();
  } catch (error) {
    queueMicrotask(() => {
      throw error;
    });
  }
}
