/**
 * The Link Transport adapters (#15) against the in-memory virtual Link. They live
 * here, not in packages/transport, because the transport package must not depend on
 * the simulator. Everything the Link sends is simulated.
 */
import {
  createTauriLinkPort,
  createWebSerialPort,
  LinkError,
  LinkTransport,
  requestLinkPort,
  type LinkPort,
  type LinkTransportOptions,
  type RawReport,
  type TransportState,
  type WebSerialPortLike,
} from '@balancelab/transport';
import { describeTransportContract, VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { VirtualBoard } from './virtual-board.ts';
import { HCI_STATUS, VirtualLink, type VirtualLinkOptions } from './virtual-link.ts';

const BOARD = '02:00:00:00:00:01';
const STATUS_REQUEST = Uint8Array.of(0x15, 0x00);

/** The ESP32 ROM banner, as a 921600-baud reader sees it: noise, then a delimiter. */
const ROM_BANNER = Uint8Array.from([0x12, 0x9a, 0x7f, 0x44, 0x00, 0xe0, 0xfc, 0x31, 0x08, 0x00]);

/**
 * A LinkPort over the virtual Link. Each write moves the virtual clock by `stepMs`,
 * so the Link answers before the write returns, the way a fast real Link answers
 * before the host's timeouts.
 */
class VirtualLinkPort implements LinkPort {
  readonly #link: VirtualLink;
  readonly #scheduler: VirtualScheduler;
  readonly #stepMs: number;
  readonly #data = new Set<(b: Uint8Array) => void>();
  readonly #lost = new Set<(e: unknown) => void>();
  #open = false;
  opens = 0;
  closes = 0;
  /** Bytes the port delivers right after it opens, before anything the Link sends. */
  bootNoise: Uint8Array | undefined;

  constructor(link: VirtualLink, scheduler: VirtualScheduler, stepMs = 150) {
    this.#link = link;
    this.#scheduler = scheduler;
    this.#stepMs = stepMs;
    link.onData((bytes) => {
      if (this.#open) for (const l of [...this.#data]) l(bytes);
    });
  }

  open(): Promise<void> {
    this.#open = true;
    this.opens++;
    const noise = this.bootNoise;
    if (noise !== undefined)
      queueMicrotask(() => {
        for (const l of [...this.#data]) l(noise);
      });
    return Promise.resolve();
  }

  write(bytes: Uint8Array): Promise<void> {
    if (!this.#open) return Promise.reject(new Error('port closed'));
    this.#link.write(bytes);
    this.#scheduler.advance(this.#stepMs);
    return Promise.resolve();
  }

  onData(listener: (b: Uint8Array) => void): () => void {
    this.#data.add(listener);
    return () => this.#data.delete(listener);
  }

  onLost(listener: (e: unknown) => void): () => void {
    this.#lost.add(listener);
    return () => this.#lost.delete(listener);
  }

  close(): Promise<void> {
    if (this.#open) this.closes++;
    this.#open = false;
    return Promise.resolve();
  }

  /** The USB cable is pulled. */
  unplug(): void {
    this.#open = false;
    for (const l of [...this.#lost]) l(new Error('device lost (simulated)'));
  }
}

function rig(
  linkOptions: Partial<Omit<VirtualLinkOptions, 'scheduler'>> = {},
  transportOptions: Partial<LinkTransportOptions> = {},
) {
  const scheduler = new VirtualScheduler();
  const board = new VirtualBoard({ scheduler, profile: { address: BOARD }, seed: 7 });
  const link = new VirtualLink({ scheduler, boards: [board], seed: 3, ...linkOptions });
  const port = new VirtualLinkPort(link, scheduler);
  const transport = new LinkTransport({
    kind: 'link-serial',
    port,
    scheduler,
    boardAddress: BOARD,
    ...transportOptions,
  });
  const states: TransportState[] = [];
  const reports: RawReport[] = [];
  transport.onState((s) => states.push(s));
  transport.onReport((r) => reports.push(r));
  /** Lets microtasks run, then moves the virtual clock. */
  const tick = async (ms: number) => {
    await flush();
    scheduler.advance(ms);
    await flush();
  };
  return { scheduler, board, link, port, transport, states, reports, tick };
}

/** Runs pending microtasks and stream callbacks. No real time passes on the virtual clock. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

/** Runs `open` while moving the virtual clock, for paths that wait on Link timeouts. */
async function openWhileTicking(
  r: ReturnType<typeof rig>,
  stepMs: number,
  steps: number,
): Promise<unknown> {
  let outcome: unknown = 'pending';
  r.transport.open().then(
    () => (outcome = 'resolved'),
    (error: unknown) => (outcome = error),
  );
  for (let i = 0; i < steps && outcome === 'pending'; i++) await r.tick(stepMs);
  return outcome;
}

describeTransportContract('link-serial (virtual Link)', () => {
  const r = rig();
  return {
    transport: r.transport,
    produceReports: async () => {
      await r.transport.send(STATUS_REQUEST);
      await r.tick(50);
    },
  };
});

/** A Web Serial port over the virtual Link, with WHATWG streams as Chrome has them. */
function fakeWebSerialPort(link: VirtualLink, scheduler: VirtualScheduler): WebSerialPortLike {
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  let readable: ReadableStream<Uint8Array> | null = null;
  let writable: WritableStream<Uint8Array> | null = null;
  link.onData((bytes) => controller?.enqueue(bytes));
  return {
    get readable() {
      return readable;
    },
    get writable() {
      return writable;
    },
    open: (options) => {
      expect(options.baudRate).toBe(921_600);
      readable = new ReadableStream<Uint8Array>({ start: (c) => (controller = c) });
      writable = new WritableStream<Uint8Array>({
        write: (chunk) => {
          link.write(chunk);
          scheduler.advance(150);
        },
      });
      return Promise.resolve();
    },
    close: () => {
      controller = undefined;
      readable = null;
      writable = null;
      return Promise.resolve();
    },
    getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x7523 }),
  };
}

describeTransportContract('link-webserial (virtual Link)', () => {
  const scheduler = new VirtualScheduler();
  const board = new VirtualBoard({ scheduler, profile: { address: BOARD }, seed: 7 });
  const link = new VirtualLink({ scheduler, boards: [board], seed: 3 });
  const transport = new LinkTransport({
    kind: 'link-webserial',
    port: createWebSerialPort(fakeWebSerialPort(link, scheduler)),
    scheduler,
    boardAddress: BOARD,
  });
  return {
    transport,
    produceReports: async () => {
      await transport.send(STATUS_REQUEST);
      await flush();
      scheduler.advance(50);
      await flush();
    },
  };
});

/**
 * The desktop app's native serial commands, faked over the virtual Link: what
 * `transport_open` / `transport_send` / `transport_close` with kind `link-serial` do.
 */
function fakeTauri(link: VirtualLink, scheduler: VirtualScheduler) {
  const calls: string[] = [];
  let emit: ((m: unknown) => void) | undefined;
  link.onData((bytes) => emit?.({ type: 'data', bytes: Array.from(bytes) }));
  const api = {
    channel: (onMessage: (m: unknown) => void) => onMessage,
    invoke: <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
      calls.push(command);
      if (command === 'transport_open') {
        expect(args).toMatchObject({ kind: 'link-serial', id: '/dev/ttyUSB0' });
        emit = args?.['onEvent'] as (m: unknown) => void;
      } else if (command === 'transport_send') {
        link.write(Uint8Array.from(args?.['bytes'] as number[]));
        scheduler.advance(150);
      } else if (command === 'transport_close') {
        emit = undefined;
      }
      return Promise.resolve(undefined as T);
    },
  };
  const unplug = () => emit?.({ type: 'lost', error: { kind: 'serial', remedy: 'replugLink' } });
  const notice = (message: string) => emit?.({ type: 'notice', message });
  return { api, calls, unplug, notice };
}

describeTransportContract('link-serial (desktop commands, virtual Link)', () => {
  const scheduler = new VirtualScheduler();
  const board = new VirtualBoard({ scheduler, profile: { address: BOARD }, seed: 7 });
  const link = new VirtualLink({ scheduler, boards: [board], seed: 3 });
  const transport = new LinkTransport({
    kind: 'link-serial',
    port: createTauriLinkPort(fakeTauri(link, scheduler).api, '/dev/ttyUSB0'),
    scheduler,
    boardAddress: BOARD,
  });
  return {
    transport,
    produceReports: async () => {
      await transport.send(STATUS_REQUEST);
      scheduler.advance(50);
      await flush();
    },
  };
});

describe('LinkTransport over the desktop commands', () => {
  it('reports a lost port from the native side as unplugged, and closes it', async () => {
    const scheduler = new VirtualScheduler();
    const board = new VirtualBoard({ scheduler, profile: { address: BOARD }, seed: 7 });
    const link = new VirtualLink({ scheduler, boards: [board], seed: 3 });
    const tauri = fakeTauri(link, scheduler);
    const transport = new LinkTransport({
      kind: 'link-serial',
      port: createTauriLinkPort(tauri.api, '/dev/ttyUSB0'),
      scheduler,
      boardAddress: BOARD,
    });
    const states: TransportState[] = [];
    transport.onState((s) => states.push(s));
    await transport.open();
    tauri.unplug();
    await flush();
    expect(states.at(-1)).toBe('disconnected');
    expect(transport.lastError?.kind).toBe('unplugged');
    expect(tauri.calls.at(-1)).toBe('transport_close');
  });
  it("keeps the native side's port notices in the session diagnostics", async () => {
    const scheduler = new VirtualScheduler();
    const board = new VirtualBoard({ scheduler, profile: { address: BOARD }, seed: 7 });
    const link = new VirtualLink({ scheduler, boards: [board], seed: 3 });
    const tauri = fakeTauri(link, scheduler);
    const port = createTauriLinkPort(tauri.api, '/dev/ttyUSB0');
    const transport = new LinkTransport({
      kind: 'link-serial',
      port,
      scheduler,
      boardAddress: BOARD,
    });
    await transport.open();
    tauri.notice('the port refused 921600 baud (ENOTTY): opened without setting a speed');
    await flush();
    expect(transport.session.diagnostics.portNotices).toEqual([
      'the port refused 921600 baud (ENOTTY): opened without setting a speed',
    ]);
  });
});

describe('LinkTransport over the virtual Link', () => {
  it('handshakes, connects with the host PIN, and reports the firmware version', async () => {
    const r = rig();
    await r.transport.open();
    expect(r.states).toEqual(['connecting', 'connected']);
    expect(r.transport.info).toMatchObject({
      adapter: 'BalanceLab Link',
      firmwareVersion: '0.1.0',
      boardAddress: BOARD,
    });
    expect(r.transport.session.diagnostics.logs).toContainEqual({
      level: 'info',
      text: 'pin reply (host address reversed)',
    });
    await r.transport.close();
  });

  it('ignores the ROM banner before HELLO_ACK and counts it in diagnostics only', async () => {
    const r = rig();
    r.port.bootNoise = ROM_BANNER;
    await r.transport.open();
    const d = r.transport.session.diagnostics;
    expect(d.framesIgnoredBeforeHello).toBeGreaterThan(0);
    expect(d.badFrames).toBe(0);
    expect(r.states).not.toContain('error');
    await r.transport.close();
  });

  it('passes reports through with the Link clock (µs since Link boot)', async () => {
    const r = rig({ bootUs: 5_000_000 });
    await r.transport.open();
    await r.transport.send(STATUS_REQUEST);
    await r.tick(50);
    expect(r.reports.length).toBeGreaterThan(0);
    const first = r.reports[0];
    expect(first?.clock).toBe('link');
    expect(first?.bytes[0]).toBe(0x20); // status report (PRT-24)
    expect(first?.tUs).toBeGreaterThanOrEqual(5_000_000);
    await r.transport.close();
  });

  it('retries HELLO three times, then says no Link answers', async () => {
    const r = rig({ faults: { silent: true } });
    const outcome = await openWhileTicking(r, 500, 20);
    expect(outcome).toBeInstanceOf(LinkError);
    expect((outcome as LinkError).kind).toBe('no-answer');
    expect(r.transport.session.diagnostics.helloAttempts).toBe(4);
    expect(r.states).toEqual(['connecting', 'error']);
    expect(r.port.closes).toBe(1);
  });

  it('asks for the web flasher when the firmware is older than the app needs', async () => {
    const r = rig({ firmwareVersion: { major: 0, minor: 0, patch: 9 } });
    await expect(r.transport.open()).rejects.toMatchObject({ kind: 'firmware-outdated' });
    expect(r.transport.lastError?.kind).toBe('firmware-outdated');
    expect(r.states).toEqual(['connecting', 'error']);
  });

  it('honours a newer minimum firmware set by the app', async () => {
    const r = rig({}, { minFirmware: { major: 0, minor: 2, patch: 0 } });
    await expect(r.transport.open()).rejects.toMatchObject({ kind: 'firmware-outdated' });
  });

  it('asks to update the app when the Link speaks a newer protocol', async () => {
    const r = rig({ protocolVersion: 2 });
    await expect(r.transport.open()).rejects.toMatchObject({ kind: 'app-outdated' });
  });

  it('reports a failed connection with its HCI status', async () => {
    const r = rig({ faults: { connectStatus: HCI_STATUS.PAGE_TIMEOUT } });
    await expect(r.transport.open()).rejects.toMatchObject({
      kind: 'connect-failed',
      status: HCI_STATUS.PAGE_TIMEOUT,
    });
    expect(r.states.at(-1)).toBe('error');
  });

  it('reports an unknown board address as a failed connection', async () => {
    const r = rig({}, { boardAddress: '02:00:00:00:00:99' });
    await expect(r.transport.open()).rejects.toMatchObject({ kind: 'connect-failed' });
  });

  it('goes disconnected when the board drops, and reconnects on the same port', async () => {
    const r = rig();
    await r.transport.open();
    r.link.dropConnection();
    await r.tick(5);
    expect(r.states.at(-1)).toBe('disconnected');
    await expect(r.transport.send(STATUS_REQUEST)).rejects.toMatchObject({ kind: 'not-ready' });
    await r.transport.open();
    expect(r.states.at(-1)).toBe('connected');
    expect(r.port.opens).toBe(1);
    await r.transport.close();
  });

  it('says the Link was unplugged, and reopens the port afterwards', async () => {
    const r = rig();
    await r.transport.open();
    // The Link is USB-powered: unplugging it also resets it.
    r.port.unplug();
    r.link.shutdown();
    await r.tick(5);
    expect(r.states.at(-1)).toBe('disconnected');
    expect(r.transport.lastError?.kind).toBe('unplugged');
    await r.transport.open();
    expect(r.port.opens).toBe(2);
    expect(r.states.at(-1)).toBe('connected');
    await r.transport.close();
  });

  it('takes over a connection the Link kept through a port glitch', async () => {
    const r = rig();
    await r.transport.open();
    r.port.unplug(); // the port drops, but the Link stays powered and connected
    await r.tick(5);
    expect(r.link.connectedAddress).toBe(BOARD);
    await r.transport.open();
    expect(r.states.at(-1)).toBe('connected');
    expect(r.link.connectedAddress).toBe(BOARD);
    await r.transport.close();
  });

  it('without an address, waits for a paired board to connect by itself', async () => {
    const r = rig();
    await r.transport.open(); // pairs with the host PIN: the board is now bonded
    await r.transport.close();

    const scheduler = r.scheduler;
    const port = new VirtualLinkPort(r.link, scheduler);
    const t = new LinkTransport({ kind: 'link-serial', port, scheduler });
    let opened = false;
    void t.open().then(() => (opened = true));
    await r.tick(10);
    expect(opened).toBe(false);
    expect(r.link.boardConnects(BOARD)).toBe(true);
    await r.tick(200);
    expect(opened).toBe(true);
    expect(t.info.boardAddress).toBe(BOARD);
    await t.close();
  });

  it('close disconnects the board on the Link and ends in disconnected', async () => {
    const r = rig();
    await r.transport.open();
    expect(r.link.connectedAddress).toBe(BOARD);
    await r.transport.close();
    await r.tick(5);
    expect(r.link.connectedAddress).toBeNull();
    expect(r.states.at(-1)).toBe('disconnected');
  });

  it('an aborted open stops the handshake and closes the port', async () => {
    const r = rig({ faults: { silent: true } });
    const controller = new AbortController();
    const opening = r.transport.open(controller.signal);
    await flush();
    controller.abort();
    await expect(opening).rejects.toMatchObject({ kind: 'aborted' });
    expect(r.port.closes).toBe(1);
  });
});

describe('LinkSession scan', () => {
  it('reports the boards the Link finds', async () => {
    const r = rig();
    await r.transport.session.start();
    const found: string[] = [];
    r.transport.session.onLinkState((m) => {
      if (m.state === 'found') found.push(m.address);
    });
    await r.transport.session.scan(1);
    await r.tick(1200);
    expect(found).toEqual([BOARD]);
    await r.transport.session.close();
  });
});

describe('Web Serial port', () => {
  it('asks the browser for the known USB-to-UART bridges', async () => {
    let filters: unknown;
    await requestLinkPort({
      requestPort: (options) => {
        filters = options?.filters;
        return Promise.resolve({} as WebSerialPortLike);
      },
    });
    expect(filters).toContainEqual({ usbVendorId: 0x10c4, usbProductId: 0xea60 });
    expect(filters).toContainEqual({ usbVendorId: 0x1a86, usbProductId: 0x7523 });
  });

  it('reports a lost port when the stream errors (unplugged)', async () => {
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const port = createWebSerialPort({
      readable: new ReadableStream<Uint8Array>({ start: (c) => (controller = c) }),
      writable: new WritableStream<Uint8Array>(),
      open: () => Promise.resolve(),
      close: () => Promise.resolve(),
    });
    const lost: unknown[] = [];
    port.onLost((e) => lost.push(e));
    await port.open();
    controller?.error(new Error('The device has been lost.'));
    await flush();
    expect(lost).toHaveLength(1);
    await expect(port.write(Uint8Array.of(0))).rejects.toThrow('not open');
  });
});
