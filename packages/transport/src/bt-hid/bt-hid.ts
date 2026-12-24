/**
 * `bt-hid` Transport adapter (spec §6.3, §7.3): Bluetooth direct through the
 * desktop app's native layer. Rust pairs the board, opens it (hidapi on
 * Windows, IOBluetooth L2CAP on macOS) and streams raw reports; this adapter
 * only turns that stream into the Transport contract. It parses nothing
 * (architecture invariant 2).
 *
 * The native calls go through an injected {@link BtHidBridge}, so the adapter
 * is tested without Tauri, and a rename of a native command costs one line in
 * {@link createTauriBtHidBridge}. The command shapes are the ones posted on
 * issue #57.
 */
import type { RawReport, Transport, TransportInfo, TransportState } from '../contract.ts';

/** One event from the native report stream. */
export type BtHidEvent =
  /** An input report: report ID first, no `0xA1` header (PRT-21); native monotonic µs. */
  | { type: 'report'; bytes: number[]; tUs: number }
  /** The link dropped. The driver decides whether to reconnect (BRD-02). */
  | { type: 'disconnected'; error?: unknown };

export interface BtHidOpenArgs {
  kind: 'bt-hid';
  /** Board address or HID path, as `bt_scan` / `transport_list` gave it. */
  id: string;
  /** The experimental macOS path (#19, ADR-0005); ignored on other systems. */
  macosBluetoothDirect: boolean;
}

/** The native calls the adapter needs. */
export interface BtHidBridge {
  open(args: BtHidOpenArgs, onEvent: (event: BtHidEvent) => void): Promise<void>;
  /** Resolves with the output method that worked (J+21 step WBT-4). */
  send(args: { id: string; bytes: number[] }): Promise<{ method: string }>;
  close(args: { id: string }): Promise<void>;
}

/** What {@link createTauriBtHidBridge} needs from `@tauri-apps/api/core`. */
export interface TauriApi {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  /** Builds a Tauri `Channel` whose messages go to `onMessage`. */
  channel(onMessage: (message: unknown) => void): unknown;
}

/** The bridge on the Tauri commands `transport_open`, `transport_send` and `transport_close`. */
export function createTauriBtHidBridge(api: TauriApi): BtHidBridge {
  return {
    open: (args, onEvent) =>
      api
        .invoke<unknown>('transport_open', {
          ...args,
          onEvent: api.channel((message) => {
            onEvent(message as BtHidEvent);
          }),
        })
        .then(() => undefined),
    send: (args) => api.invoke<{ method: string }>('transport_send', args),
    close: (args) => api.invoke<unknown>('transport_close', args).then(() => undefined),
  };
}

export type BtHidErrorCode =
  'aborted' | 'already-open' | 'closed' | 'not-open' | 'invalid-report' | 'native';

export class BtHidError extends Error {
  override readonly name = 'BtHidError';
  readonly code: BtHidErrorCode;
  /** The error the native layer returned, for diagnostics and spec §11 remedies. */
  readonly native: unknown;

  constructor(code: BtHidErrorCode, message: string, native?: unknown) {
    super(message);
    this.code = code;
    this.native = native;
  }

  /** Wraps whatever the native layer rejected with. */
  static fromNative(native: unknown): BtHidError {
    return new BtHidError('native', messageOf(native), native);
  }
}

export interface BtHidOptions {
  /** Board address or HID path to open. */
  id: string;
  /** The experimental macOS path; off by default (ADR-0005). */
  macosBluetoothDirect?: boolean;
  /** Board address, for `info`. */
  boardAddress?: string;
  /** Operating system, for `info`. */
  os?: string;
}

type Phase = 'idle' | 'opening' | 'open' | 'dropped' | 'closed';

export class BtHidTransport implements Transport {
  readonly kind = 'bt-hid';
  readonly info: TransportInfo;

  readonly #bridge: BtHidBridge;
  readonly #id: string;
  readonly #macos: boolean;
  readonly #reportListeners = new Set<(r: RawReport) => void>();
  readonly #stateListeners = new Set<(s: TransportState) => void>();
  #phase: Phase = 'idle';
  /** Counts opens, so that events of an earlier native stream are ignored. */
  #session = 0;
  #detachAbort: (() => void) | undefined;
  #dropped = 0;
  #outputMethod: string | undefined;
  #lastError: BtHidError | undefined;

  constructor(bridge: BtHidBridge, options: BtHidOptions) {
    this.#bridge = bridge;
    this.#id = options.id;
    this.#macos = options.macosBluetoothDirect ?? false;
    this.info = {
      adapter: 'Bluetooth (HID)',
      ...(options.os === undefined ? {} : { os: options.os }),
      ...(options.boardAddress === undefined ? {} : { boardAddress: options.boardAddress }),
    };
  }

  /** Malformed reports dropped since construction (empty, non-byte values, bad time). */
  get droppedReports(): number {
    return this.#dropped;
  }

  /** The output method that last worked: `WriteFile`, `HidD_SetOutputReport`, … */
  get outputMethod(): string | undefined {
    return this.#outputMethod;
  }

  /** The last native error: a failed open or a dropped link. */
  get lastError(): BtHidError | undefined {
    return this.#lastError;
  }

  async open(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted === true) throw new BtHidError('aborted', 'open was aborted');
    if (this.#phase === 'closed') throw new BtHidError('closed', 'this transport was closed');
    if (this.#phase === 'opening' || this.#phase === 'open')
      throw new BtHidError('already-open', 'already open');

    const reopening = this.#phase === 'dropped';
    const session = ++this.#session;
    this.#phase = 'opening';
    this.#emitState('connecting');
    if (reopening) {
      // Free the old native handle first, in case the native side did not
      // close it when the link dropped. It may already be gone: ignore errors.
      await this.#bridge.close({ id: this.#id }).catch(() => undefined);
      if (this.#currentPhase() !== 'opening')
        throw new BtHidError('closed', 'closed while reopening');
    }
    try {
      await this.#bridge.open(
        { kind: 'bt-hid', id: this.#id, macosBluetoothDirect: this.#macos },
        (event) => {
          this.#onEvent(session, event);
        },
      );
    } catch (native) {
      if (this.#currentPhase() === 'opening') {
        this.#phase = 'dropped';
        this.#lastError = BtHidError.fromNative(native);
        this.#emitState('error');
      }
      throw BtHidError.fromNative(native);
    }
    // The phase and the signal may have changed while the native open ran.
    if (isAborted(signal)) {
      await this.close();
      throw new BtHidError('aborted', 'open was aborted');
    }
    if (this.#currentPhase() !== 'opening') throw new BtHidError('closed', 'closed while opening');
    this.#phase = 'open';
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
    if (wasLive) {
      this.#emitState('disconnected');
      try {
        await this.#bridge.close({ id: this.#id });
      } catch (native) {
        this.#lastError = BtHidError.fromNative(native);
      }
    }
  }

  async send(bytes: Uint8Array): Promise<void> {
    if (this.#phase !== 'open') throw new BtHidError('not-open', 'not connected');
    if (bytes.length === 0)
      throw new BtHidError('invalid-report', 'an output report has at least its report ID');
    try {
      const { method } = await this.#bridge.send({ id: this.#id, bytes: Array.from(bytes) });
      this.#outputMethod = method;
    } catch (native) {
      throw BtHidError.fromNative(native);
    }
  }

  onReport(listener: (r: RawReport) => void): () => void {
    this.#reportListeners.add(listener);
    return () => this.#reportListeners.delete(listener);
  }

  onState(listener: (s: TransportState) => void): () => void {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }

  /** The phase, read through a call so that checks after an `await` are not narrowed away. */
  #currentPhase(): Phase {
    return this.#phase;
  }

  #onEvent(session: number, event: BtHidEvent): void {
    if (session !== this.#session || this.#phase !== 'open') return;
    if (event.type === 'disconnected') {
      this.#phase = 'dropped';
      this.#detachAbort?.();
      this.#detachAbort = undefined;
      if (event.error !== undefined) this.#lastError = BtHidError.fromNative(event.error);
      this.#emitState('disconnected');
      return;
    }
    const bytes = toBytes(event.bytes);
    if (bytes === undefined || !Number.isFinite(event.tUs)) {
      this.#dropped++;
      return;
    }
    for (const listener of [...this.#reportListeners]) {
      deliver(() => {
        listener({ bytes: bytes.slice(), tUs: event.tUs, clock: 'native' });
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

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function toBytes(values: unknown): Uint8Array | undefined {
  if (!Array.isArray(values) || values.length === 0) return undefined;
  for (const v of values) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 255) return undefined;
  }
  return Uint8Array.from(values as number[]);
}

function messageOf(native: unknown): string {
  if (native instanceof Error) return native.message;
  if (typeof native === 'string') return native;
  if (typeof native === 'object' && native !== null) {
    const message = (native as Record<string, unknown>)['message'];
    if (typeof message === 'string') return message;
  }
  return 'native error';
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
