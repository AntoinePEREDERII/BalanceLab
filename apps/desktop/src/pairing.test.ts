import type { TauriApi } from '@balancelab/transport';
import type { PairingStep } from '@balancelab/ui';
import { describe, expect, it } from 'vitest';
import type { BtDevice, NativeError, PairingResult } from './native.ts';
import { createDesktopPairing } from './pairing.ts';

interface FakeChannel {
  onMessage: (message: unknown) => void;
}

/** A fake of the two Tauri calls; each command answers from `answers`. */
function fakeApi(answers: Record<string, (args: Record<string, unknown>) => Promise<unknown>>) {
  const calls: { command: string; args: Record<string, unknown> }[] = [];
  const api: TauriApi = {
    invoke: <T>(command: string, args: Record<string, unknown> = {}) => {
      calls.push({ command, args });
      const answer = answers[command];
      return (
        answer ? answer(args) : Promise.reject(new Error(`unexpected ${command}`))
      ) as Promise<T>;
    },
    channel: (onMessage): FakeChannel => ({ onMessage }),
  };
  return { api, calls };
}

const BOARD: BtDevice = {
  address: '00:1B:7A:00:00:01',
  name: 'Nintendo RVL-WBC-01',
  kind: 'board',
  paired: false,
};
const REMOTE: BtDevice = { ...BOARD, address: '00:1B:7A:00:00:02', kind: 'wiiRemote' };

function result(extra: Partial<PairingResult> = {}): PairingResult {
  return {
    address: BOARD.address,
    pinSource: 'host-address-reversed',
    authAttempts: 1,
    diagnostics: [],
    ...extra,
  };
}

function stepChannel(args: Record<string, unknown>): FakeChannel {
  return args['onStep'] as FakeChannel;
}

const noSteps = () => undefined;

describe('desktop pairing bridge (issue #86)', () => {
  it('pairs on Windows through bt_pair and forwards its steps', async () => {
    const { api, calls } = fakeApi({
      bt_pair: (args) => {
        const channel = stepChannel(args);
        channel.onMessage({ step: 'scanning', round: 1 });
        channel.onMessage({ step: 'paired' });
        return Promise.resolve(
          result({ authAttempts: 2, diagnostics: [{ tMs: 5, event: 'found' }] }),
        );
      },
    });
    const pairing = createDesktopPairing({ os: 'windows', api });
    const steps: PairingStep[] = [];

    const outcome = await pairing.bridge.pair({
      onStep: (step) => steps.push(step),
      signal: new AbortController().signal,
    });

    expect(steps).toEqual([{ step: 'scanning', round: 1 }, { step: 'paired' }]);
    expect(outcome).toEqual({
      pinSource: 'host-address-reversed',
      authAttempts: 2,
      diagnostics: [{ tMs: 5, event: 'found' }],
    });
    expect(calls.map((call) => call.command)).toEqual(['bt_pair']);
    expect(calls[0]?.args).toMatchObject({ address: '', macosBluetoothDirect: false });
  });

  it('on macOS, scans first and pairs the first board it lists', async () => {
    const { api, calls } = fakeApi({
      bt_scan: () => Promise.resolve([REMOTE, BOARD]),
      bt_pair: () => Promise.resolve(result()),
    });
    const pairing = createDesktopPairing({ os: 'macos', macosBluetoothDirect: true, api });
    const steps: PairingStep[] = [];

    await pairing.bridge.pair({
      onStep: (step) => steps.push(step),
      signal: new AbortController().signal,
    });

    expect(calls.map((call) => call.command)).toEqual(['bt_scan', 'bt_pair']);
    expect(calls[0]?.args).toEqual({ macosBluetoothDirect: true });
    expect(calls[1]?.args).toMatchObject({ address: BOARD.address, macosBluetoothDirect: true });
    expect(steps[0]).toEqual({ step: 'scanning', round: 1 });
    expect(pairing.pairedBoard()).toEqual({ id: BOARD.address, address: BOARD.address });
  });

  it('on macOS, reports board-not-found when the scan lists no board', async () => {
    const { api, calls } = fakeApi({ bt_scan: () => Promise.resolve([REMOTE]) });
    const pairing = createDesktopPairing({ os: 'macos', macosBluetoothDirect: true, api });

    const error = await pairing.bridge
      .pair({ onStep: noSteps, signal: new AbortController().signal })
      .catch((e: unknown) => e);

    expect(error).toMatchObject({
      kind: 'bluetooth',
      command: 'bt_scan',
      remedy: 'retryWithSync',
      failure: 'board-not-found',
    });
    expect(calls.map((call) => call.command)).toEqual(['bt_scan']);
    expect(pairing.pairedBoard()).toBeUndefined();
  });

  it('passes the error of bt_pair through unchanged', async () => {
    const failure: NativeError = {
      kind: 'bluetooth',
      command: 'bt_pair',
      remedy: 'useLink',
      message: 'HID device did not appear',
      failure: 'hid-device-timeout',
      advice: ['press-sync-and-retry', 'use-link'],
    };
    // Tauri rejects with the plain object the Rust side serialised.
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    const { api } = fakeApi({ bt_pair: () => Promise.reject(failure) });
    const pairing = createDesktopPairing({ os: 'windows', api });

    await expect(
      pairing.bridge.pair({ onStep: noSteps, signal: new AbortController().signal }),
    ).rejects.toBe(failure);
    expect(pairing.pairedBoard()).toBeUndefined();
  });

  it('rejects with AbortError on abort and ignores what comes after', async () => {
    let finish: (value: PairingResult) => void = () => undefined;
    let channel: FakeChannel | undefined;
    const { api, calls } = fakeApi({
      // Builds without the cancel command (#85) reject it: the bridge ignores that.
      bt_pair_cancel: () => Promise.reject(new Error('unknown command')),
      bt_pair: (args) => {
        channel = stepChannel(args);
        return new Promise((resolve) => {
          finish = resolve;
        });
      },
    });
    const pairing = createDesktopPairing({ os: 'windows', api });
    const controller = new AbortController();
    const steps: PairingStep[] = [];

    const pending = pairing.bridge.pair({
      onStep: (s) => steps.push(s),
      signal: controller.signal,
    });
    channel?.onMessage({ step: 'found' });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.map((call) => call.command)).toEqual(['bt_pair', 'bt_pair_cancel']);
    channel?.onMessage({ step: 'paired' });
    finish(result({ hidPath: '\\\\?\\hid#board' }));
    await Promise.resolve();
    expect(steps).toEqual([{ step: 'found' }]);
    expect(pairing.pairedBoard()).toBeUndefined();
  });

  it('rejects at once when the signal is already aborted', async () => {
    const { api, calls } = fakeApi({});
    const controller = new AbortController();
    controller.abort();

    await expect(
      createDesktopPairing({ os: 'macos', api }).bridge.pair({
        onStep: noSteps,
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls).toEqual([]);
  });

  it('stops after the macOS scan when aborted during it', async () => {
    let listed: (devices: BtDevice[]) => void = () => undefined;
    const { api, calls } = fakeApi({
      bt_scan: () =>
        new Promise((resolve) => {
          listed = resolve;
        }),
    });
    const controller = new AbortController();
    const pending = createDesktopPairing({ os: 'macos', api }).bridge.pair({
      onStep: noSteps,
      signal: controller.signal,
    });
    await Promise.resolve();
    controller.abort();
    listed([BOARD]);

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    await Promise.resolve();
    expect(calls.map((call) => call.command)).toEqual(['bt_scan', 'bt_pair_cancel']);
  });
});

describe('opening the paired board (issue #86)', () => {
  it('never uses the HID path as the board address on Windows', async () => {
    const { api } = fakeApi({ bt_pair: () => Promise.resolve(result({ hidPath: 'hid#1' })) });
    const pairing = createDesktopPairing({ os: 'windows', api });
    await pairing.bridge.pair({ onStep: noSteps, signal: new AbortController().signal });

    expect(pairing.pairedBoard()).toEqual({ id: 'hid#1', address: BOARD.address });
    expect(pairing.openTransport().info.boardAddress).toBe(BOARD.address);
  });

  it('opens the HID path on Windows, with the board address from bt_pair', async () => {
    const hidPath = '\\\\?\\hid#{00001124}&vid_057e&pid_0306#1';
    const { api, calls } = fakeApi({
      bt_pair: () => Promise.resolve(result({ hidPath, address: BOARD.address })),
      transport_open: () => Promise.resolve(undefined),
    });
    const pairing = createDesktopPairing({ os: 'windows', api });
    await pairing.bridge.pair({ onStep: noSteps, signal: new AbortController().signal });

    expect(pairing.pairedBoard()).toEqual({ id: hidPath, address: BOARD.address });
    const transport = pairing.openTransport();
    expect(transport.kind).toBe('bt-hid');
    expect(transport.info).toMatchObject({ os: 'windows', boardAddress: BOARD.address });
    await transport.open();
    expect(calls[1]).toMatchObject({
      command: 'transport_open',
      args: { kind: 'bt-hid', id: hidPath, macosBluetoothDirect: false },
    });
  });

  it('opens the board address on macOS, with the macOS path setting', async () => {
    const { api, calls } = fakeApi({
      bt_scan: () => Promise.resolve([BOARD]),
      bt_pair: () => Promise.resolve(result()),
      transport_open: () => Promise.resolve(undefined),
    });
    const pairing = createDesktopPairing({ os: 'macos', macosBluetoothDirect: true, api });
    await pairing.bridge.pair({ onStep: noSteps, signal: new AbortController().signal });

    const transport = pairing.openTransport();
    expect(transport.info).toMatchObject({ os: 'macos', boardAddress: BOARD.address });
    await transport.open();
    expect(calls[2]).toMatchObject({
      command: 'transport_open',
      args: { id: BOARD.address, macosBluetoothDirect: true },
    });
  });

  it('refuses to open before a pairing, or when Windows gave no HID path', async () => {
    const { api } = fakeApi({ bt_pair: () => Promise.resolve(result()) });
    const pairing = createDesktopPairing({ os: 'windows', api });
    expect(() => pairing.openTransport()).toThrow(/no paired board/);

    await pairing.bridge.pair({ onStep: noSteps, signal: new AbortController().signal });
    expect(pairing.pairedBoard()).toBeUndefined();
    expect(() => pairing.openTransport()).toThrow(/no paired board/);
  });
});
