// @vitest-environment node
import { serializeBlrec, type Blrec } from '@balancelab/transport';
import { describe, expect, it } from 'vitest';
import { ConnectionProblemError } from './problems.ts';
import { SimTransport } from '@balancelab/simulator';
import {
  replayFromFile,
  SIMULATOR_DEMO_LOAD_KG,
  standardPaths,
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
});
