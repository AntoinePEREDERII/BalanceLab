// @vitest-environment node
import { serializeBlrec, type Blrec } from '@balancelab/transport';
import { describe, expect, it } from 'vitest';
import { ConnectionProblemError } from './problems.ts';
import { replayFromFile, standardPaths } from './standardPaths.ts';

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
});
