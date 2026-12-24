import { describe, expect, it } from 'vitest';
import type { RawReport, TransportState } from '../contract.ts';
import { describeTransportContract } from '../testing/transport-contract.ts';
import {
  BtHidError,
  BtHidTransport,
  createTauriBtHidBridge,
  type BtHidBridge,
  type BtHidEvent,
  type BtHidOpenArgs,
} from './bt-hid.ts';

/** In-memory bridge: records calls and lets the test push native events. */
class FakeBridge implements BtHidBridge {
  readonly calls: string[] = [];
  readonly sent: number[][] = [];
  emit: ((event: BtHidEvent) => void) | undefined;
  openArgs: BtHidOpenArgs | undefined;
  openResult: Promise<void> = Promise.resolve();
  sendError: unknown;
  method = 'WriteFile';

  open(args: BtHidOpenArgs, onEvent: (event: BtHidEvent) => void): Promise<void> {
    this.calls.push(`open ${args.id}`);
    this.openArgs = args;
    this.emit = onEvent;
    return this.openResult;
  }

  send(args: { id: string; bytes: number[] }): Promise<{ method: string }> {
    this.calls.push(`send ${args.id}`);
    // Tauri rejects with the serialised NativeError, a plain object, not an Error.
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    if (this.sendError !== undefined) return Promise.reject(this.sendError);
    this.sent.push(args.bytes);
    return Promise.resolve({ method: this.method });
  }

  close(args: { id: string }): Promise<void> {
    this.calls.push(`close ${args.id}`);
    return Promise.resolve();
  }
}

const ID = '00:1F:32:AA:BB:CC';

function setup(options: { macosBluetoothDirect?: boolean } = {}) {
  const bridge = new FakeBridge();
  const transport = new BtHidTransport(bridge, {
    id: ID,
    boardAddress: ID,
    os: 'windows',
    ...options,
  });
  const reports: RawReport[] = [];
  const states: TransportState[] = [];
  transport.onReport((r) => reports.push(r));
  transport.onState((s) => states.push(s));
  return { bridge, transport, reports, states };
}

describeTransportContract('bt-hid', () => {
  const bridge = new FakeBridge();
  const transport = new BtHidTransport(bridge, { id: ID });
  return {
    transport,
    produceReports: () => {
      bridge.emit?.({ type: 'report', bytes: [0x20, 0x00, 0x00], tUs: 1_000 });
      bridge.emit?.({ type: 'report', bytes: [0x32, 0x00, 0x00, 0x01], tUs: 11_000 });
      return Promise.resolve();
    },
  };
});

describe('BtHidTransport (spec §6.3, §7.3)', () => {
  it('describes itself as bt-hid with the board address and OS', () => {
    const { transport } = setup();
    expect(transport.kind).toBe('bt-hid');
    expect(transport.info).toEqual({ adapter: 'Bluetooth (HID)', os: 'windows', boardAddress: ID });
  });

  it('opens the native transport with the macOS setting, off by default', async () => {
    const off = setup();
    await off.transport.open();
    expect(off.bridge.openArgs).toEqual({ kind: 'bt-hid', id: ID, macosBluetoothDirect: false });
    const on = setup({ macosBluetoothDirect: true });
    await on.transport.open();
    expect(on.bridge.openArgs?.macosBluetoothDirect).toBe(true);
  });

  it('PRT-21: passes report bytes through as they come, with the native clock', async () => {
    const { bridge, transport, reports } = setup();
    await transport.open();
    bridge.emit?.({ type: 'report', bytes: [0x32, 0x00, 0x00, 0x12, 0x34], tUs: 42 });
    expect(reports).toEqual([
      { bytes: Uint8Array.of(0x32, 0x00, 0x00, 0x12, 0x34), tUs: 42, clock: 'native' },
    ]);
  });

  it('drops malformed reports and counts them', async () => {
    const { bridge, transport, reports } = setup();
    await transport.open();
    bridge.emit?.({ type: 'report', bytes: [], tUs: 1 });
    bridge.emit?.({ type: 'report', bytes: [0x20, 256], tUs: 2 });
    bridge.emit?.({ type: 'report', bytes: [0x20], tUs: Number.NaN });
    expect(reports).toHaveLength(0);
    expect(transport.droppedReports).toBe(3);
  });

  it('sends output reports as byte arrays and remembers the method that worked (WBT-4)', async () => {
    const { bridge, transport } = setup();
    await transport.open();
    expect(transport.outputMethod).toBeUndefined();
    bridge.method = 'HidD_SetOutputReport';
    await transport.send(Uint8Array.of(0x11, 0x10));
    expect(bridge.sent).toEqual([[0x11, 0x10]]);
    expect(transport.outputMethod).toBe('HidD_SetOutputReport');
  });

  it('refuses an empty output report', async () => {
    const { transport } = setup();
    await transport.open();
    await expect(transport.send(new Uint8Array())).rejects.toMatchObject({
      code: 'invalid-report',
    });
  });

  it('wraps a native send failure and keeps the native error', async () => {
    const { bridge, transport } = setup();
    await transport.open();
    const native = { kind: 'bluetooth', command: 'transport_send', message: 'write refused' };
    bridge.sendError = native;
    const error: unknown = await transport.send(Uint8Array.of(0x15, 0x00)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BtHidError);
    expect(error).toMatchObject({ code: 'native', native, message: 'write refused' });
  });

  it('goes to error when the native open fails, and can be opened again', async () => {
    const { bridge, transport, states } = setup();
    bridge.openResult = Promise.reject(new Error('no adapter'));
    bridge.openResult.catch(() => undefined);
    await expect(transport.open()).rejects.toMatchObject({ code: 'native' });
    expect(states).toEqual(['connecting', 'error']);
    bridge.openResult = Promise.resolve();
    await transport.open();
    expect(states.at(-1)).toBe('connected');
  });

  it('reports a dropped link as disconnected and allows a new open (BRD-02)', async () => {
    const { bridge, transport, states, reports } = setup();
    await transport.open();
    const native = { kind: 'bluetooth', command: 'transport_open', message: 'link lost' };
    bridge.emit?.({ type: 'disconnected', error: native });
    expect(states).toEqual(['connecting', 'connected', 'disconnected']);
    expect(transport.lastError).toMatchObject({ code: 'native', native });
    bridge.emit?.({ type: 'report', bytes: [0x20], tUs: 5 });
    expect(reports).toHaveLength(0);
    await expect(transport.send(Uint8Array.of(0x15, 0x00))).rejects.toMatchObject({
      code: 'not-open',
    });
    await transport.open();
    expect(states.at(-1)).toBe('connected');
    expect(bridge.calls.filter((c) => c.startsWith('open'))).toHaveLength(2);
  });

  it('frees the old native handle before reopening after a dropped link', async () => {
    const { bridge, transport, states } = setup();
    await transport.open();
    bridge.emit?.({ type: 'disconnected' });
    bridge.close = (args) => {
      bridge.calls.push(`close ${args.id}`);
      return Promise.reject(new Error('already closed'));
    };
    await transport.open();
    expect(bridge.calls).toEqual([`open ${ID}`, `close ${ID}`, `open ${ID}`]);
    expect(states.at(-1)).toBe('connected');
  });

  it('refuses a second open while reopening, and stops if closed meanwhile', async () => {
    const { bridge, transport } = setup();
    await transport.open();
    bridge.emit?.({ type: 'disconnected' });
    const pendingCloses: (() => void)[] = [];
    bridge.close = () =>
      new Promise((resolve) => {
        pendingCloses.push(resolve);
      });
    const reopening = transport.open();
    await expect(transport.open()).rejects.toMatchObject({ code: 'already-open' });
    const closing = transport.close();
    for (const release of pendingCloses) release();
    await closing;
    await expect(reopening).rejects.toMatchObject({ code: 'closed' });
    expect(bridge.calls.filter((c) => c.startsWith('open'))).toHaveLength(1);
  });

  it('refuses a second open while open, and any open after close', async () => {
    const { transport } = setup();
    await transport.open();
    await expect(transport.open()).rejects.toMatchObject({ code: 'already-open' });
    await transport.close();
    await expect(transport.open()).rejects.toMatchObject({ code: 'closed' });
  });

  it('closes the native side once', async () => {
    const { bridge, transport } = setup();
    await transport.open();
    await transport.close();
    await transport.close();
    expect(bridge.calls).toEqual([`open ${ID}`, `close ${ID}`]);
  });

  it('closes when the open signal is aborted, during or after open', async () => {
    const during = setup();
    let finishOpen: () => void = () => undefined;
    during.bridge.openResult = new Promise((resolve) => {
      finishOpen = resolve;
    });
    const controller = new AbortController();
    const opening = during.transport.open(controller.signal);
    controller.abort();
    finishOpen();
    await expect(opening).rejects.toMatchObject({ code: 'aborted' });
    expect(during.bridge.calls).toContain(`close ${ID}`);
    expect(during.states.at(-1)).toBe('disconnected');

    const after = setup();
    const later = new AbortController();
    await after.transport.open(later.signal);
    later.abort();
    await Promise.resolve();
    expect(after.states.at(-1)).toBe('disconnected');
    expect(after.bridge.calls).toContain(`close ${ID}`);
  });

  it('isolates a throwing listener from the others', async () => {
    const { bridge, transport, reports } = setup();
    transport.onReport(() => {
      throw new Error('listener bug');
    });
    const errors: unknown[] = [];
    const original = globalThis.queueMicrotask;
    globalThis.queueMicrotask = (run) => {
      try {
        run();
      } catch (error) {
        errors.push(error);
      }
    };
    try {
      await transport.open();
      bridge.emit?.({ type: 'report', bytes: [0x20], tUs: 1 });
    } finally {
      globalThis.queueMicrotask = original;
    }
    expect(reports).toHaveLength(1);
    expect(errors).toHaveLength(1);
  });
});

describe('createTauriBtHidBridge', () => {
  it('maps the bridge onto the Tauri commands posted on #57', async () => {
    const calls: [string, Record<string, unknown> | undefined][] = [];
    let channelHandler: ((m: BtHidEvent) => void) | undefined;
    const channel = { tag: 'channel' };
    const bridge = createTauriBtHidBridge({
      invoke: <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
        calls.push([command, args]);
        return Promise.resolve(
          (command === 'transport_send' ? { method: 'WriteFile' } : undefined) as T,
        );
      },
      channel: (onMessage) => {
        channelHandler = onMessage;
        return channel;
      },
    });
    const events: BtHidEvent[] = [];
    await bridge.open({ kind: 'bt-hid', id: ID, macosBluetoothDirect: false }, (e) =>
      events.push(e),
    );
    channelHandler?.({ type: 'report', bytes: [0x20], tUs: 1 });
    await expect(bridge.send({ id: ID, bytes: [0x15, 0x00] })).resolves.toEqual({
      method: 'WriteFile',
    });
    await bridge.close({ id: ID });
    expect(calls).toEqual([
      ['transport_open', { kind: 'bt-hid', id: ID, macosBluetoothDirect: false, onEvent: channel }],
      ['transport_send', { id: ID, bytes: [0x15, 0x00] }],
      ['transport_close', { id: ID }],
    ]);
    expect(events).toEqual([{ type: 'report', bytes: [0x20], tUs: 1 }]);
  });
});

describe('BtHidError', () => {
  it('takes the message of a native error, an Error or a string', () => {
    expect(BtHidError.fromNative({ kind: 'bluetooth', message: 'x' }).message).toBe('x');
    expect(BtHidError.fromNative(new Error('y')).message).toBe('y');
    expect(BtHidError.fromNative('z').message).toBe('z');
    expect(BtHidError.fromNative(42).message).toBe('native error');
    expect(new BtHidError('closed', 'c').name).toBe('BtHidError');
  });
});
