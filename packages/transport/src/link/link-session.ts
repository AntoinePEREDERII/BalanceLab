/**
 * Host side of a Link serial session (docs/link/serial-protocol.md §5–6): the
 * handshake, the version gate, scans, connections and the report stream of one
 * Link on one port. The Link Transport adapters sit on top of it; a pairing
 * screen can use it directly to scan.
 *
 * It parses only the Link framing. Board reports pass through untouched
 * (architecture invariant 2), with the Link clock timestamp.
 */
import {
  checkCompatibility,
  encodeMessage,
  LinkFrameReader,
  type BtAddress,
  type FirmwareVersion,
  type LinkErrorCode,
  type LinkMessage,
  type PairingMode,
} from '@balancelab/link-protocol';
import { realScheduler, type Scheduler } from '../scheduler.ts';
import type { LinkPort } from './link-port.ts';

export type HelloAck = Extract<LinkMessage, { type: 'HELLO_ACK' }>;
export type LinkStateMessage = Extract<LinkMessage, { type: 'LINK_STATE' }>;

export type LinkErrorKind =
  /** The signal was aborted. */
  | 'aborted'
  /** The session was closed. */
  | 'closed'
  /** A call that needs the handshake came before it, or after a failed one. */
  | 'not-ready'
  /** `start` while starting or started. */
  | 'already-started'
  /** The port could not be opened (missing, busy, no permission). */
  | 'port'
  /** No HELLO_ACK after every retry: no Link on this port (serial-protocol.md §5, step 6). */
  | 'no-answer'
  /** Older protocol or firmware than this app needs: open the web flasher (spec §11). */
  | 'firmware-outdated'
  /** The Link speaks a newer protocol: update BalanceLab. */
  | 'app-outdated'
  /** The port went away: the Link was unplugged (spec §11). */
  | 'unplugged'
  /** CONNECT ended in `disconnected`; `status` holds the HCI status. */
  | 'connect-failed'
  /** No `connected` within the connection timeout. */
  | 'connect-timeout'
  /** The Link answered a command with ERROR. */
  | 'link';

export class LinkError extends Error {
  override readonly name = 'LinkError';
  readonly kind: LinkErrorKind;
  /** HCI status of a failed connection, or the Link's ERROR code. */
  readonly status: number | LinkErrorCode | undefined;
  override readonly cause: unknown;

  constructor(
    kind: LinkErrorKind,
    message: string,
    extra: { status?: number | LinkErrorCode; cause?: unknown } = {},
  ) {
    super(message);
    this.kind = kind;
    this.status = extra.status;
    this.cause = extra.cause;
  }
}

export interface LinkSessionOptions {
  /** Default: the real clock. Tests pass a VirtualScheduler. */
  scheduler?: Scheduler;
  /** Oldest firmware this app accepts. Default 0.1.0, the first protocol-v1 firmware. */
  minFirmware?: FirmwareVersion;
  /** Wait for HELLO_ACK, per attempt. Default 1000 ms (serial-protocol.md §5). */
  helloTimeoutMs?: number;
  /** HELLO retries after the first attempt. Default 3 (serial-protocol.md §5). */
  helloRetries?: number;
  /** Most LOG lines kept for diagnostics. Default 50. */
  logLimit?: number;
}

export const DEFAULT_MIN_FIRMWARE: FirmwareVersion = { major: 0, minor: 1, patch: 0 };

/** Counters and recent lines for "copy diagnostics". They hold no personal data. */
export interface LinkDiagnostics {
  /**
   * Frame errors before the first HELLO_ACK. The ESP32 ROM prints a boot banner at
   * 115200 baud, which reads as bad frames at 921600 (firmware/esp32-link/README.md):
   * they are counted here and never shown to the user.
   */
  framesIgnoredBeforeHello: number;
  /** Frame errors after the handshake. */
  badFrames: number;
  /** HELLO attempts of the last handshake. */
  helloAttempts: number;
  /** ERROR messages from the Link, most recent last. */
  linkErrors: { code: LinkErrorCode; text: string }[];
  /** LOG lines from the Link, most recent last. */
  logs: { level: string; text: string }[];
  /** REPORT_OUT the Link refused because no board was connected. */
  reportsRefused: number;
  /** Notes from the serial port's native side, most recent last (LinkPort.onNotice). */
  portNotices: string[];
}

type Phase = 'idle' | 'starting' | 'ready' | 'failed' | 'closed';

interface Waiter {
  match(m: LinkMessage): boolean;
  resolve(m: LinkMessage): void;
  reject(error: LinkError): void;
}

export class LinkSession {
  readonly #port: LinkPort;
  readonly #scheduler: Scheduler;
  readonly #minFirmware: FirmwareVersion;
  readonly #helloTimeoutMs: number;
  readonly #helloRetries: number;
  readonly #logLimit: number;
  readonly #reader = new LinkFrameReader();
  readonly #waiters = new Set<Waiter>();
  readonly #reportListeners = new Set<(report: Uint8Array, tUs: bigint) => void>();
  readonly #stateListeners = new Set<(m: LinkStateMessage) => void>();
  readonly #lostListeners = new Set<(error: LinkError) => void>();
  #phase: Phase = 'idle';
  #ack: HelloAck | undefined;
  #connected: BtAddress | null = null;
  #unsubscribe: (() => void)[] = [];
  #lostError: LinkError | undefined;
  readonly #diagnostics: LinkDiagnostics = {
    framesIgnoredBeforeHello: 0,
    badFrames: 0,
    helloAttempts: 0,
    linkErrors: [],
    logs: [],
    reportsRefused: 0,
    portNotices: [],
  };

  constructor(port: LinkPort, options: LinkSessionOptions = {}) {
    this.#port = port;
    this.#scheduler = options.scheduler ?? realScheduler;
    this.#minFirmware = options.minFirmware ?? DEFAULT_MIN_FIRMWARE;
    this.#helloTimeoutMs = options.helloTimeoutMs ?? 1000;
    this.#helloRetries = options.helloRetries ?? 3;
    this.#logLimit = options.logLimit ?? 50;
  }

  /** The Link's HELLO_ACK, once the handshake answered. */
  get hello(): HelloAck | undefined {
    return this.#ack;
  }

  /** True after a successful handshake, until the session closes or the port is lost. */
  get ready(): boolean {
    return this.#phase === 'ready';
  }

  /** Address of the board connected to the Link, or null. */
  get connectedAddress(): BtAddress | null {
    return this.#connected;
  }

  get diagnostics(): LinkDiagnostics {
    return structuredClone(this.#diagnostics);
  }

  /** Firmware version as "major.minor.patch", once known. */
  get firmwareVersion(): string | undefined {
    const v = this.#ack?.firmwareVersion;
    return v === undefined ? undefined : `${String(v.major)}.${String(v.minor)}.${String(v.patch)}`;
  }

  /**
   * Opens the port and runs the handshake: `0x00`, then HELLO until HELLO_ACK, then the
   * version gate. Rejects with `no-answer`, `firmware-outdated` or `app-outdated`; the
   * port is closed again then.
   */
  async start(signal?: AbortSignal): Promise<HelloAck> {
    if (signal?.aborted === true) throw new LinkError('aborted', 'start was aborted');
    if (this.#phase === 'closed') throw new LinkError('closed', 'this Link session was closed');
    if (this.#phase === 'starting' || this.#phase === 'ready')
      throw new LinkError('already-started', 'the Link session is already started');
    this.#phase = 'starting';
    this.#ack = undefined;
    this.#connected = null;
    this.#lostError = undefined;
    this.#diagnostics.helloAttempts = 0;
    try {
      // Listen first: a port may deliver bytes as soon as it opens (the ROM banner).
      this.#unsubscribe = [
        this.#port.onData((bytes) => {
          this.#onData(bytes);
        }),
        this.#port.onLost((cause) => {
          this.#onLost(cause);
        }),
        this.#port.onNotice?.((text) => {
          push(this.#diagnostics.portNotices, text, this.#logLimit);
        }) ?? noop,
      ];
      await this.#port.open(signal).catch((cause: unknown) => {
        throw cause instanceof LinkError
          ? cause
          : new LinkError('port', `the serial port could not be opened: ${messageOf(cause)}`, {
              cause,
            });
      });
      const ack = await this.#handshake(signal);
      const verdict = checkCompatibility(ack, { minFirmware: this.#minFirmware });
      if (verdict.status === 'update-firmware')
        throw new LinkError('firmware-outdated', `Link firmware out of date: ${verdict.reason}`);
      if (verdict.status === 'update-app')
        throw new LinkError('app-outdated', `BalanceLab is older than the Link: ${verdict.reason}`);
      if (this.#currentPhase() !== 'starting') throw this.#notStarting();
      this.#phase = 'ready';
      return ack;
    } catch (error) {
      if (this.#currentPhase() === 'starting') {
        this.#phase = 'failed';
        await this.#release();
      }
      throw error;
    }
  }

  /** Starts a Bluetooth inquiry; `found` states arrive through `onLinkState`. 0 = the Link's default. */
  async scan(durationS = 0): Promise<void> {
    await this.#send({ type: 'SCAN_START', durationS });
  }

  /**
   * Connects a board and resolves once the Link reports it `connected`. With a PIN rule
   * the Link pairs first (PRT-14). Rejects with `connect-failed` (HCI status in
   * `status`), `connect-timeout`, or `link` (for example ERROR busy).
   */
  async connect(
    address: BtAddress,
    pairing: PairingMode,
    options: { signal?: AbortSignal; timeoutMs?: number } = {},
  ): Promise<void> {
    const target = address.toLowerCase();
    if (this.#connected === target) return;
    let m = await this.#connectOnce(target, pairing, options);
    if (m.type === 'ERROR' && m.code === 'busy') {
      // After a port glitch the Link may still hold a connection this session never
      // saw: release it once, then try again.
      const released = this.#wait(
        (x) =>
          (x.type === 'LINK_STATE' && x.address === target && x.state === 'disconnected') ||
          (x.type === 'ERROR' && x.code === 'not-connected'),
        { timeoutMs: 2000, kind: 'connect-timeout', signal: options.signal },
      );
      await this.#send({ type: 'DISCONNECT', address: target });
      await released;
      m = await this.#connectOnce(target, pairing, options);
    }
    if (m.type === 'ERROR')
      throw new LinkError('link', `the Link refused CONNECT: ${m.text}`, { status: m.code });
    if (m.type === 'LINK_STATE' && m.state === 'disconnected')
      throw new LinkError(
        'connect-failed',
        `the board did not connect (HCI status 0x${m.status.toString(16).padStart(2, '0')})`,
        {
          status: m.status,
        },
      );
  }

  async #connectOnce(
    target: BtAddress,
    pairing: PairingMode,
    options: { signal?: AbortSignal; timeoutMs?: number },
  ): Promise<LinkMessage> {
    const outcome = this.#wait(
      (m) =>
        (m.type === 'LINK_STATE' &&
          m.address === target &&
          (m.state === 'connected' || m.state === 'disconnected')) ||
        (m.type === 'ERROR' && (m.code === 'busy' || m.code === 'bluetooth')),
      { timeoutMs: options.timeoutMs ?? 30_000, kind: 'connect-timeout', signal: options.signal },
    );
    await this.#send({ type: 'CONNECT', address: target, pairing });
    return outcome.catch((error: unknown) => {
      if (error instanceof LinkError && error.kind === 'connect-timeout') {
        // Give up on the Link side too, so it is free for the next attempt.
        void this.#send({ type: 'DISCONNECT', address: target }).catch(() => undefined);
      }
      throw error;
    });
  }

  /**
   * Waits for a paired board to connect to the Link by itself (its power button,
   * LNK-15). Resolves with its address at once when a board is already connected.
   */
  async waitForBoard(
    options: { signal?: AbortSignal; timeoutMs?: number } = {},
  ): Promise<BtAddress> {
    this.#assertReady();
    if (this.#connected !== null) return this.#connected;
    const m = await this.#wait((x) => x.type === 'LINK_STATE' && x.state === 'connected', {
      timeoutMs: options.timeoutMs ?? Infinity,
      kind: 'connect-timeout',
      signal: options.signal,
    });
    return (m as LinkStateMessage).address;
  }

  /** Disconnects the board (or cancels a pending connection). */
  async disconnect(address: BtAddress): Promise<void> {
    await this.#send({ type: 'DISCONNECT', address: address.toLowerCase() });
  }

  /** Sends an output report, `[reportId, ...payload]`, to the connected board. */
  async sendReport(report: Uint8Array): Promise<void> {
    await this.#send({ type: 'REPORT_OUT', report });
  }

  /** Raw input reports of the connected board, with the Link clock (µs since Link boot). */
  onReport(listener: (report: Uint8Array, tUs: bigint) => void): () => void {
    this.#reportListeners.add(listener);
    return () => this.#reportListeners.delete(listener);
  }

  /** Every LINK_STATE: scans, found boards, connections and drops. */
  onLinkState(listener: (m: LinkStateMessage) => void): () => void {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }

  /** The port went away while the session was up (`unplugged`). */
  onLost(listener: (error: LinkError) => void): () => void {
    this.#lostListeners.add(listener);
    return () => this.#lostListeners.delete(listener);
  }

  /**
   * Ends the session: disconnects the board when `disconnectBoard` (the default), then
   * closes the port. Idempotent.
   */
  async close(options: { disconnectBoard?: boolean } = {}): Promise<void> {
    if (this.#phase === 'closed') return;
    const wasReady = this.#phase === 'ready';
    this.#phase = 'closed';
    if (wasReady && this.#connected !== null && options.disconnectBoard !== false) {
      const address = this.#connected;
      await this.#port.write(encodeMessage({ type: 'DISCONNECT', address })).catch(() => undefined);
    }
    this.#connected = null;
    await this.#release();
  }

  async #handshake(signal: AbortSignal | undefined): Promise<HelloAck> {
    for (let attempt = 0; attempt <= this.#helloRetries; attempt++) {
      this.#diagnostics.helloAttempts = attempt + 1;
      const ack = this.#wait((m) => m.type === 'HELLO_ACK', {
        timeoutMs: this.#helloTimeoutMs,
        kind: 'no-answer',
        signal,
      });
      // 0x00 resynchronises the Link's decoder (serial-protocol.md §5, step 1).
      const bytes = encodeMessage({ type: 'HELLO', protocolVersion: 1 });
      await this.#port.write(concat(Uint8Array.of(0x00), bytes));
      try {
        const m = await ack;
        if (m.type === 'HELLO_ACK') {
          this.#ack = m;
          return m;
        }
      } catch (error) {
        if (!(error instanceof LinkError) || error.kind !== 'no-answer') throw error;
      }
    }
    throw new LinkError(
      'no-answer',
      `no BalanceLab Link answers on this port (${String(this.#helloRetries + 1)} HELLO without HELLO_ACK)`,
    );
  }

  #onData(bytes: Uint8Array): void {
    for (const r of this.#reader.push(bytes)) {
      if (!r.ok) {
        if (this.#ack === undefined) this.#diagnostics.framesIgnoredBeforeHello++;
        else this.#diagnostics.badFrames++;
        continue;
      }
      this.#onMessage(r.message);
    }
  }

  #onMessage(m: LinkMessage): void {
    switch (m.type) {
      case 'REPORT_IN':
        if (this.#phase === 'ready') {
          for (const l of [...this.#reportListeners])
            deliver(() => {
              l(m.report, m.tUs);
            });
        }
        break;
      case 'LINK_STATE':
        if (m.state === 'connected') this.#connected = m.address;
        else if (m.state === 'disconnected' && this.#connected === m.address)
          this.#connected = null;
        for (const l of [...this.#stateListeners])
          deliver(() => {
            l(m);
          });
        break;
      case 'LOG':
        push(this.#diagnostics.logs, { level: m.level, text: m.text }, this.#logLimit);
        break;
      case 'ERROR':
        if (m.code === 'not-connected') this.#diagnostics.reportsRefused++;
        push(this.#diagnostics.linkErrors, { code: m.code, text: m.text }, this.#logLimit);
        break;
      default:
        break;
    }
    for (const w of [...this.#waiters]) {
      if (w.match(m)) {
        this.#waiters.delete(w);
        w.resolve(m);
      }
    }
  }

  #onLost(cause: unknown): void {
    if (this.#phase === 'closed' || this.#phase === 'failed') return;
    const error = new LinkError('unplugged', `the Link went away: ${messageOf(cause)}`, { cause });
    this.#phase = 'failed';
    this.#connected = null;
    this.#lostError = error;
    void this.#release(error);
    for (const l of [...this.#lostListeners])
      deliver(() => {
        l(error);
      });
  }

  /** Resolves with the first matching message; rejects on timeout, abort, loss or close. */
  #wait(
    match: (m: LinkMessage) => boolean,
    options: { timeoutMs: number; kind: LinkErrorKind; signal?: AbortSignal | undefined },
  ): Promise<LinkMessage> {
    const { timeoutMs, kind, signal } = options;
    return new Promise<LinkMessage>((resolve, reject) => {
      if (signal?.aborted === true) {
        reject(new LinkError('aborted', 'aborted'));
        return;
      }
      let timer: unknown;
      const finish = () => {
        this.#waiters.delete(waiter);
        if (timer !== undefined) this.#scheduler.clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        finish();
        reject(new LinkError('aborted', 'aborted'));
      };
      const waiter: Waiter = {
        match,
        resolve: (m) => {
          finish();
          resolve(m);
        },
        reject: (error) => {
          finish();
          reject(error);
        },
      };
      if (Number.isFinite(timeoutMs)) {
        timer = this.#scheduler.setTimeout(() => {
          finish();
          reject(new LinkError(kind, `no answer from the Link within ${String(timeoutMs)} ms`));
        }, timeoutMs);
      }
      signal?.addEventListener('abort', onAbort, { once: true });
      this.#waiters.add(waiter);
    });
  }

  async #send(m: LinkMessage): Promise<void> {
    this.#assertReady();
    await this.#port.write(encodeMessage(m));
  }

  #assertReady(): void {
    if (this.#phase === 'closed') throw new LinkError('closed', 'the Link session was closed');
    if (this.#phase !== 'ready') {
      throw this.#lostError ?? new LinkError('not-ready', 'the Link handshake has not completed');
    }
  }

  #notStarting(): LinkError {
    return this.#currentPhase() === 'closed'
      ? new LinkError('closed', 'closed while starting')
      : (this.#lostError ?? new LinkError('closed', 'stopped while starting'));
  }

  async #release(reason?: LinkError): Promise<void> {
    for (const u of this.#unsubscribe) u();
    this.#unsubscribe = [];
    const error = reason ?? new LinkError('closed', 'the Link session was closed');
    for (const w of [...this.#waiters]) w.reject(error);
    await this.#port.close().catch(() => undefined);
  }

  /** The phase, read through a call so that checks after an `await` are not narrowed away. */
  #currentPhase(): Phase {
    return this.#phase;
  }
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}

function noop(): void {
  // nothing to unsubscribe
}

function push<T>(list: T[], item: T, limit: number): void {
  list.push(item);
  if (list.length > limit) list.splice(0, list.length - limit);
}

function messageOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string') return cause;
  return 'unknown error';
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
