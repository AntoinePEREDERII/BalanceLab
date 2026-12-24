import { describe, expect, it, vi } from 'vitest';

// The second parameter types `mock.calls`; the fake only looks at the command.
const invoke = vi.fn(
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  (command: string, args?: Record<string, unknown>): Promise<unknown> =>
    Promise.resolve(command === 'transport_send' ? { method: 'WriteFile' } : undefined),
);

vi.mock('@tauri-apps/api/core', () => ({
  invoke,
  Channel: class {
    onmessage: (message: unknown) => void = () => undefined;
  },
}));

const { createBtHidTransport, tauriApi } = await import('./bt-hid.ts');

describe('bt-hid on the Tauri commands (issue #18, #57)', () => {
  it('builds a bt-hid transport for one board, macOS path off by default', () => {
    const transport = createBtHidTransport({ id: 'AA:BB', os: 'macos' });
    expect(transport.kind).toBe('bt-hid');
    expect(transport.info).toEqual({
      adapter: 'Bluetooth (HID)',
      os: 'macos',
      boardAddress: 'AA:BB',
    });
  });

  it('never shows a Windows HID path as the board address', () => {
    const path = String.raw`\\?\hid#board`;
    expect(createBtHidTransport({ id: path, os: 'windows' }).info).toEqual({
      adapter: 'Bluetooth (HID)',
      os: 'windows',
    });
    expect(
      createBtHidTransport({ id: path, os: 'windows', boardAddress: '00:1E:35:01:02:03' }).info
        .boardAddress,
    ).toBe('00:1E:35:01:02:03');
  });

  it('opens, streams reports from the channel, sends and closes through the commands', async () => {
    invoke.mockClear();
    const transport = createBtHidTransport({ id: 'AA:BB', macosBluetoothDirect: true });
    const reports: number[][] = [];
    transport.onReport((r) => reports.push(Array.from(r.bytes)));
    await transport.open();

    const [command, args] = invoke.mock.calls[0] ?? [];
    expect(command).toBe('transport_open');
    expect(args).toMatchObject({ kind: 'bt-hid', id: 'AA:BB', macosBluetoothDirect: true });
    const channel = args?.['onEvent'] as { onmessage: (m: unknown) => void };
    channel.onmessage({ type: 'report', bytes: [0x20, 0x00], tUs: 3 });
    expect(reports).toEqual([[0x20, 0x00]]);

    await transport.send(Uint8Array.of(0x15, 0x00));
    expect(transport.outputMethod).toBe('WriteFile');
    await transport.close();
    expect(invoke.mock.calls.map(([c]) => c)).toEqual([
      'transport_open',
      'transport_send',
      'transport_close',
    ]);
  });

  it('gives each channel its own handler', () => {
    const seen: unknown[] = [];
    const channel = tauriApi.channel((m) => seen.push(m)) as { onmessage: (m: unknown) => void };
    channel.onmessage('x');
    expect(seen).toEqual(['x']);
  });
});
