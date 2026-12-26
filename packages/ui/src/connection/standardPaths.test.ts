// @vitest-environment node
import { serializeBlrec, type Blrec, type TauriSerialApi } from '@balancelab/transport';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { ConnectionProblemError } from './problems.ts';
import { SimTransport, VirtualBoard, VirtualLink } from '@balancelab/simulator';
import { toConnectionProblem } from './problems.ts';
import {
  replayFromFile,
  SIMULATOR_DEMO_LOAD_KG,
  standardPaths,
  tauriSerialLink,
  webSerialLink,
} from './standardPaths.ts';

const off = { available: false, reason: 'not-in-this-version' } as const;

/** A synthetic recording: one status report, no real board. */
const RECORDING: Blrec = {
  header: {
    format: 'blrec',
    version: 1,
    app: { name: 'BalanceLab', version: '0.0.0' },
    transport: 'sim',
    device: { name: 'Simulator' },
    calibration: null,
    startedAt: '2026-12-24T00:00:00.000Z',
  },
  records: [{ t: 0, dir: 'in', bytes: new Uint8Array([0x20, 0, 0, 0x02, 0, 0, 0xc0]) }],
};

const problemOf = async (promise: Promise<unknown>) =>
  promise.then(
    () => 'none',
    (e: unknown) => (e instanceof ConnectionProblemError ? e.problem : 'other'),
  );

describe('standard paths', () => {
  it('offers the simulator and replay, and the shell decides the Link and Bluetooth', async () => {
    const paths = standardPaths({ link: off, bluetooth: { available: true } });
    expect(paths.map((p) => [p.id, p.availability.available])).toEqual([
      ['link', false],
      ['bluetooth', true],
      ['simulator', true],
      ['replay', true],
    ]);
    const sim = await paths[2]?.createTransport();
    expect(sim?.kind).toBe('sim');
    // The demo load is on the virtual board: raw values above the 0 kg points.
    if (!(sim instanceof SimTransport)) throw new Error('expected the simulator');
    const zero = standardPaths({ link: off, bluetooth: off, simulatorLoadKg: [0, 0, 0, 0] });
    const empty = await zero[2]?.createTransport();
    if (!(empty instanceof SimTransport)) throw new Error('expected the simulator');
    sim.board.rawValues().forEach((raw, i) => {
      expect(raw).toBeGreaterThan(empty.board.rawValues()[i] ?? Infinity);
    });
    expect(SIMULATOR_DEMO_LOAD_KG.reduce((a, b) => a + b, 0)).toBe(74);
    expect(paths[3]?.needsFile).toBe(true);
    expect(await problemOf(Promise.resolve().then(() => paths[0]?.createTransport()))).toBe(
      'unknown',
    );
  });

  it('replays a valid .blrec file', async () => {
    const text = serializeBlrec(RECORDING);
    if (!text.ok) throw text.error;
    const transport = await replayFromFile(new Blob([text.value]));
    expect(transport.kind).toBe('replay');
  });

  it('rejects a missing or invalid recording with recording-invalid', async () => {
    expect(await problemOf(replayFromFile(undefined))).toBe('recording-invalid');
    expect(await problemOf(replayFromFile(new Blob(['not json'])))).toBe('recording-invalid');
  });

  it('builds the Link over Web Serial where the browser has it (spec §7.4)', async () => {
    expect(webSerialLink(undefined).availability).toEqual({
      available: false,
      reason: 'browser-unsupported',
    });
    const filters: unknown[] = [];
    const serial = {
      requestPort: (options?: { filters?: unknown[] }) => {
        filters.push(...(options?.filters ?? []));
        return Promise.resolve({
          open: () => Promise.resolve(),
          close: () => Promise.resolve(),
          readable: null,
          writable: null,
        });
      },
    };
    const link = webSerialLink(serial);
    expect(link.availability).toEqual({ available: true });
    const paths = standardPaths({ link, bluetooth: off });
    const transport = await paths[0]?.createTransport();
    expect(transport?.kind).toBe('link-webserial');
    // The browser's picker lists the known USB-to-UART bridges first.
    expect(filters).toContainEqual({ usbVendorId: 0x1a86, usbProductId: 0x7523 });
  });

  it('a closed port picker is link-not-found', async () => {
    const serial = {
      requestPort: () => Promise.reject(new DOMException('No port selected', 'NotFoundError')),
    };
    const paths = standardPaths({ link: webSerialLink(serial), bluetooth: off });
    expect(await problemOf(Promise.resolve().then(() => paths[0]?.createTransport()))).toBe(
      'link-not-found',
    );
  });

  describe('the Link over the desktop serial commands (#117)', () => {
    const PORTS = [
      { kind: 'link-serial', id: '/dev/ttyUSB0', label: 'USB Serial', bridge: 'CH340' },
      { kind: 'link-serial', id: '/dev/ttyS0', label: 'ttyS0' },
      { kind: 'link-serial', id: 'COM5', label: 'USB-SERIAL CH340 (COM5)', bridge: 'CH340' },
    ];

    /** The desktop commands, faked over the in-memory virtual Link. */
    function fakeDesktop(
      ports: unknown[],
      options: {
        firmware?: { major: number; minor: number; patch: number };
        openError?: unknown;
      } = {},
    ) {
      const scheduler = new VirtualScheduler();
      const board = new VirtualBoard({ scheduler, seed: 7 });
      const link = new VirtualLink({
        scheduler,
        boards: [board],
        seed: 3,
        ...(options.firmware === undefined ? {} : { firmwareVersion: options.firmware }),
      });
      const opened: string[] = [];
      let emit: ((m: unknown) => void) | undefined;
      link.onData((bytes) => emit?.({ type: 'data', bytes: Array.from(bytes) }));
      const api: TauriSerialApi = {
        channel: (onMessage) => onMessage,
        invoke: <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
          if (command === 'transport_list') return Promise.resolve(ports as T);
          if (command === 'transport_open') {
            if (options.openError !== undefined) {
              // Tauri rejects with the serialised NativeError object, not an Error.
              // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
              return Promise.reject(options.openError);
            }
            opened.push(String(args?.['id']));
            emit = args?.['onEvent'] as (m: unknown) => void;
          } else if (command === 'transport_send') {
            link.write(Uint8Array.from(args?.['bytes'] as number[]));
            scheduler.advance(150);
          }
          return Promise.resolve(undefined as T);
        },
      };
      return { api, scheduler, opened };
    }

    it('lists the serial ports, Link bridges marked as recommended', async () => {
      const { api, scheduler } = fakeDesktop(PORTS);
      const link = tauriSerialLink(api, { scheduler });
      expect(link.availability).toEqual({ available: true });
      expect(await link.listChoices?.()).toEqual([
        { id: '/dev/ttyUSB0', label: 'USB Serial (CH340)', recommended: true },
        { id: '/dev/ttyS0', label: 'ttyS0' },
        { id: 'COM5', label: 'USB-SERIAL CH340 (COM5)', recommended: true },
      ]);
    });

    it('opens the chosen port, or the first Link bridge, and runs the Link session', async () => {
      const desktop = fakeDesktop(PORTS, { firmware: { major: 0, minor: 0, patch: 9 } });
      const link = tauriSerialLink(desktop.api, { scheduler: desktop.scheduler });
      const chosen = await link.createTransport(undefined, '/dev/ttyS0');
      expect(chosen.kind).toBe('link-serial');
      // An old firmware proves the bytes went both ways through the commands.
      expect(toConnectionProblem(await chosen.open().catch((e: unknown) => e))).toBe(
        'link-firmware-outdated',
      );
      const preferred = await link.createTransport();
      await preferred.open().catch(() => undefined);
      expect(desktop.opened).toEqual(['/dev/ttyS0', '/dev/ttyUSB0']);
    });

    it('with no serial port at all, the Link is not found', async () => {
      const { api, scheduler } = fakeDesktop([]);
      const link = tauriSerialLink(api, { scheduler });
      expect(await problemOf(Promise.resolve().then(() => link.createTransport()))).toBe(
        'link-not-found',
      );
    });

    it('a failed port list is an error, not an empty list (#125 review)', async () => {
      const scheduler = new VirtualScheduler();
      const failure = {
        kind: 'serial',
        command: 'transport_list',
        remedy: 'plugInLink',
        message: 'udev: permission denied',
      };
      const api: TauriSerialApi = {
        channel: (onMessage) => onMessage,
        // Tauri rejects with the serialised NativeError object, not an Error.
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        invoke: () => Promise.reject(failure),
      };
      const link = tauriSerialLink(api, { scheduler });
      await expect(link.listChoices?.()).rejects.toBe(failure);
      const outcome = await Promise.resolve()
        .then(() => link.createTransport())
        .catch((e: unknown) => e);
      expect(outcome).toBeInstanceOf(ConnectionProblemError);
      expect((outcome as ConnectionProblemError).problem).toBe('link-not-found');
      expect((outcome as ConnectionProblemError).message).toContain('udev: permission denied');
    });

    it('a port held by another program is link-port-busy', async () => {
      const busy = {
        kind: 'serial',
        command: 'transport_open',
        remedy: 'closeOtherApp',
        message: 'busy',
      };
      const { api, scheduler } = fakeDesktop(PORTS, { openError: busy });
      const transport = await tauriSerialLink(api, { scheduler }).createTransport();
      expect(toConnectionProblem(await transport.open().catch((e: unknown) => e))).toBe(
        'link-port-busy',
      );
    });
  });
});
