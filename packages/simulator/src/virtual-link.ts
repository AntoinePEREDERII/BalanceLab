/**
 * Virtual Link (spec §9): an emulator of the BalanceLab Link dongle that
 * speaks Link serial protocol v1 (docs/link/serial-protocol.md, ADR-004) on
 * top of VirtualBoards. The host side writes serial bytes with `write` and
 * reads them with `onData`, in memory or through the pty tool.
 *
 * Its message handling mirrors the firmware session
 * (firmware/esp32-link/components/link_protocol/link_session.c), and its
 * Bluetooth phases mirror the firmware bridge (components/link_bridge/
 * link_bridge.c): a scan restarts a scan, CONNECT cancels a scan, DISCONNECT
 * cancels a pending connection, `pairing` comes with the PIN request. The
 * timings and the HCI status codes of failures are simulator choices.
 */
import {
  CAPABILITIES,
  encodeMessage,
  LinkFrameReader,
  MESSAGE_TYPES,
  PROTOCOL_VERSION,
  type FirmwareVersion,
  type LinkErrorCode,
  type LinkMessage,
} from '@balancelab/link-protocol';
import type { Scheduler } from '@balancelab/transport';
import { createPrng, type Prng } from './prng.ts';
import type { VirtualBoard } from './virtual-board.ts';

/** HCI status codes used in LINK_STATE (Bluetooth Core, Vol 1 Part F). */
export const HCI_STATUS = {
  SUCCESS: 0x00,
  PAGE_TIMEOUT: 0x04,
  CONNECTION_TIMEOUT: 0x08,
  REMOTE_USER_TERMINATED: 0x13,
  LOCAL_HOST_TERMINATED: 0x16,
} as const;

const NO_ADDRESS = '00:00:00:00:00:00';

export interface VirtualLinkFaults {
  /** Probability (seeded) that a REPORT_IN is lost on the radio. */
  dropReportIn?: number;
  /** The Link never answers: no HELLO_ACK, nothing at all. */
  silent?: boolean;
  /** Non-zero: CONNECT ends in LINK_STATE disconnected with this HCI status. */
  connectStatus?: number;
}

export interface VirtualLinkOptions {
  scheduler: Scheduler;
  /** The boards in range. Each answers on its profile's address. */
  boards?: VirtualBoard[];
  seed?: number;
  /** Default 0.1.0, the firmware's current version (link_version.h). */
  firmwareVersion?: FirmwareVersion;
  /** Protocol spoken by this Link. Default PROTOCOL_VERSION; change it to test the version gate. */
  protocolVersion?: number;
  linkAddress?: string;
  capabilities?: number;
  /** Serial latency of every Link → host message, in ms. */
  latencyMs?: number;
  /** Link clock at the moment the emulator starts, in µs (the ESP32 booted earlier). */
  bootUs?: number;
  /** Delay between SCAN_START and each `found`, in ms. */
  scanDelayMs?: number;
  /** SCAN_START with duration 0 uses this, in seconds. */
  defaultScanS?: number;
  /** Delay from CONNECT to `connected` (or the failure), in ms. A PIN request comes halfway. */
  connectDelayMs?: number;
  faults?: VirtualLinkFaults;
}

export class VirtualLink {
  readonly #scheduler: Scheduler;
  readonly #boards: VirtualBoard[];
  readonly #prng: Prng;
  readonly #firmware: FirmwareVersion;
  readonly #protocol: number;
  readonly #address: string;
  readonly #capabilities: number;
  readonly #latencyMs: number;
  readonly #clockOffsetUs: number;
  readonly #scanDelayMs: number;
  readonly #defaultScanS: number;
  readonly #connectDelayMs: number;
  readonly #faults: VirtualLinkFaults;
  readonly #reader = new LinkFrameReader();
  readonly #listeners = new Set<(bytes: Uint8Array) => void>();

  #helloOk = false;
  /** The bridge phase of link_bridge.c. A scan can also run while connected. */
  #phase: 'idle' | 'scanning' | 'connecting' | 'connected' = 'idle';
  #peer = '';
  #connected: VirtualBoard | null = null;
  /** Boards paired with a PIN rule: they may connect to the Link by themselves. */
  readonly #bonded = new Set<string>();
  #unsubscribe: (() => void)[] = [];
  #timers: unknown[] = [];
  #scanTimers: unknown[] = [];
  #connectTimers: unknown[] = [];

  constructor(options: VirtualLinkOptions) {
    this.#scheduler = options.scheduler;
    this.#boards = options.boards ?? [];
    this.#prng = createPrng(options.seed ?? 1);
    this.#firmware = options.firmwareVersion ?? { major: 0, minor: 1, patch: 0 };
    this.#protocol = options.protocolVersion ?? PROTOCOL_VERSION;
    this.#address = options.linkAddress ?? '02:00:00:00:00:a0';
    this.#capabilities =
      options.capabilities ?? CAPABILITIES.REPORT_PASSTHROUGH | CAPABILITIES.PIN_MODE_SELECT;
    this.#latencyMs = options.latencyMs ?? 1;
    this.#clockOffsetUs = (options.bootUs ?? 1_000_000) - Math.round(this.#scheduler.now() * 1000);
    this.#scanDelayMs = options.scanDelayMs ?? 50;
    this.#defaultScanS = options.defaultScanS ?? 3;
    this.#connectDelayMs = options.connectDelayMs ?? 100;
    this.#faults = options.faults ?? {};
  }

  /**
   * A paired board connects to the Link by itself (its power button after a
   * bond, LNK-15). Returns false, and does nothing, when the board is not in
   * range, not paired, or the Link is connecting or connected.
   */
  boardConnects(address: string): boolean {
    const board = this.#board(address);
    if (board === undefined || !this.#bonded.has(address.toLowerCase())) return false;
    if (this.#phase === 'connecting' || this.#phase === 'connected') return false;
    this.#cancelScan();
    this.#phase = 'connecting';
    this.#peer = address.toLowerCase();
    this.#connectTimers.push(
      this.#later(this.#connectDelayMs, () => {
        this.#open(board, true);
      }),
    );
    return true;
  }

  /** Address of the connected board, or null. */
  get connectedAddress(): string | null {
    return this.#connected?.profile.address.toLowerCase() ?? null;
  }

  /** Serial bytes from the Link to the host. */
  onData(listener: (bytes: Uint8Array) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Serial bytes from the host to the Link, in any chunking. */
  write(bytes: Uint8Array): void {
    if (this.#faults.silent === true) return;
    for (const r of this.#reader.push(bytes)) {
      if (r.ok) {
        this.#handle(r.message);
      } else {
        // link_session.c: an unknown type gets unknown-type, every other reject bad-frame.
        this.#error(r.error.kind === 'unknown-type' ? 'unknown-type' : 'bad-frame', r.error.kind);
      }
    }
  }

  /** The board goes out of range: the link drops with a connection timeout. */
  dropConnection(): void {
    const board = this.#connected;
    if (board === null) return;
    this.#release();
    board.powerOff('host');
    this.#state('disconnected', board.profile.address, HCI_STATUS.CONNECTION_TIMEOUT);
  }

  /** Stops every timer and the connected board (for a tool shutting down). */
  shutdown(): void {
    for (const t of this.#timers) this.#scheduler.clearTimeout(t);
    this.#timers = [];
    this.#scanTimers = [];
    this.#connectTimers = [];
    const board = this.#connected;
    this.#release();
    board?.powerOff('host');
  }

  #handle(m: LinkMessage): void {
    if (m.type === 'HELLO') {
      // docs/link/serial-protocol.md §5–6: always answer with our own versions.
      this.#send({
        type: 'HELLO_ACK',
        protocolVersion: this.#protocol,
        firmwareVersion: this.#firmware,
        linkAddress: this.#address,
        capabilities: this.#capabilities,
      });
      this.#helloOk = m.protocolVersion === this.#protocol;
      if (!this.#helloOk) this.#error('unsupported-version', 'unsupported protocol version');
      return;
    }
    if (MESSAGE_TYPES[m.type] >= 0x80) {
      this.#error('bad-request', 'Link-to-host message sent to the Link');
      return;
    }
    if (!this.#helloOk) {
      this.#error('bad-request', 'send a compatible HELLO first');
      return;
    }
    switch (m.type) {
      case 'SCAN_START':
        this.#scan(m.durationS);
        break;
      case 'CONNECT':
        this.#connect(m.address, m.pairing);
        break;
      case 'DISCONNECT':
        this.#disconnect(m.address);
        break;
      case 'REPORT_OUT':
        if (this.#connected === null) this.#error('not-connected', 'report not sent');
        else this.#connected.receive(m.report);
        break;
      /* v8 ignore next 2 -- every host-to-Link type is handled above */
      default:
        this.#error('bad-request', 'unexpected message');
    }
  }

  #scan(durationS: number): void {
    if (this.#phase === 'connecting') {
      this.#error('busy', 'scan not started');
      return;
    }
    // link_bridge.c: a new SCAN_START restarts the discovery.
    this.#cancelScan();
    if (this.#phase === 'idle') this.#phase = 'scanning';
    this.#state('scanning', NO_ADDRESS, HCI_STATUS.SUCCESS);
    this.#boards.forEach((board, i) => {
      this.#scanTimers.push(
        this.#later(this.#scanDelayMs * (i + 1), () => {
          this.#state('found', board.profile.address, HCI_STATUS.SUCCESS, board.profile.name);
        }),
      );
    });
    const s = durationS === 0 ? this.#defaultScanS : durationS;
    this.#scanTimers.push(
      this.#later(s * 1000, () => {
        this.#scanTimers = [];
        if (this.#phase !== 'scanning') return;
        this.#phase = 'idle';
        this.#state('idle', NO_ADDRESS, HCI_STATUS.SUCCESS);
      }),
    );
  }

  /** Stops the discovery without a LINK_STATE (CONNECT takes over, as in link_bridge.c). */
  #cancelScan(): void {
    this.#cancel(this.#scanTimers);
    this.#scanTimers = [];
    if (this.#phase === 'scanning') this.#phase = 'idle';
  }

  #connect(address: string, pairing: 'none' | 'host-pin' | 'board-pin'): void {
    if (this.#phase === 'connecting' || this.#phase === 'connected') {
      this.#error('busy', 'connect not started');
      return;
    }
    this.#cancelScan();
    this.#phase = 'connecting';
    this.#peer = address.toLowerCase();
    this.#state('connecting', address, HCI_STATUS.SUCCESS);
    const board = this.#board(address);
    if (pairing !== 'none' && board !== undefined) {
      // The PIN request arrives during the connection (link_bridge_on_pin_request).
      this.#connectTimers.push(
        this.#later(this.#connectDelayMs / 2, () => {
          this.#state('pairing', address, HCI_STATUS.SUCCESS);
          this.#log(
            pairing === 'host-pin'
              ? 'pin reply (host address reversed)'
              : 'pin reply (board address reversed)',
          );
        }),
      );
    }
    this.#connectTimers.push(
      this.#later(this.#connectDelayMs, () => {
        this.#connectTimers = [];
        const status = this.#faults.connectStatus ?? HCI_STATUS.SUCCESS;
        if (board === undefined || status !== HCI_STATUS.SUCCESS) {
          this.#phase = 'idle';
          this.#state(
            'disconnected',
            address,
            board === undefined ? HCI_STATUS.PAGE_TIMEOUT : status,
          );
          return;
        }
        if (pairing !== 'none') this.#bonded.add(address.toLowerCase());
        this.#open(board, false);
      }),
    );
  }

  /** The HID channels are open (link_bridge_on_open). */
  #open(board: VirtualBoard, incoming: boolean): void {
    this.#connectTimers = [];
    this.#phase = 'connected';
    this.#connected = board;
    this.#unsubscribe = [
      board.onReport((report, tUs) => {
        const drop = this.#faults.dropReportIn ?? 0;
        if (drop > 0 && this.#prng.next() < drop) return;
        // REPORT_IN carries the Link clock: µs since Link boot (serial-protocol.md §4).
        this.#send({ type: 'REPORT_IN', tUs: BigInt(tUs + this.#clockOffsetUs), report });
      }),
      board.onPowerOff((reason) => {
        if (reason !== 'idle') return;
        this.#release();
        this.#state('disconnected', board.profile.address, HCI_STATUS.REMOTE_USER_TERMINATED);
      }),
    ];
    board.powerOn();
    if (incoming) this.#log('board connected to the Link');
    // link_bridge.c sends `connected` with an empty name.
    this.#state('connected', board.profile.address, HCI_STATUS.SUCCESS);
  }

  #disconnect(address: string): void {
    const ours =
      (this.#phase === 'connected' || this.#phase === 'connecting') &&
      this.#peer === address.toLowerCase();
    if (!ours) {
      this.#error('not-connected', 'disconnect not started');
      return;
    }
    // A pending connection is cancelled; an open one is closed.
    this.#cancel(this.#connectTimers);
    this.#connectTimers = [];
    const board = this.#connected;
    this.#release();
    board?.powerOff('host');
    this.#state('disconnected', address, HCI_STATUS.LOCAL_HOST_TERMINATED);
  }

  #release(): void {
    for (const u of this.#unsubscribe) u();
    this.#unsubscribe = [];
    this.#connected = null;
    if (this.#phase === 'connected' || this.#phase === 'connecting') this.#phase = 'idle';
  }

  #board(address: string): VirtualBoard | undefined {
    return this.#boards.find((b) => b.profile.address.toLowerCase() === address.toLowerCase());
  }

  #log(text: string): void {
    this.#send({ type: 'LOG', level: 'info', text });
  }

  #state(
    state: Extract<LinkMessage, { type: 'LINK_STATE' }>['state'],
    address: string,
    status: number,
    name = '',
  ): void {
    this.#send({ type: 'LINK_STATE', state, address: address.toLowerCase(), status, name });
  }

  #error(code: LinkErrorCode, text: string): void {
    this.#send({ type: 'ERROR', code, text });
  }

  #later(ms: number, run: () => void): unknown {
    const t = this.#scheduler.setTimeout(() => {
      this.#timers = this.#timers.filter((x) => x !== t);
      run();
    }, ms);
    this.#timers.push(t);
    return t;
  }

  #cancel(timers: unknown[]): void {
    for (const t of timers) this.#scheduler.clearTimeout(t);
    this.#timers = this.#timers.filter((x) => !timers.includes(x));
  }

  /** Every Link → host message goes out after the serial latency, in order. */
  #send(m: LinkMessage): void {
    const bytes = encodeMessage(m);
    this.#later(this.#latencyMs, () => {
      for (const l of [...this.#listeners]) l(bytes);
    });
  }
}
