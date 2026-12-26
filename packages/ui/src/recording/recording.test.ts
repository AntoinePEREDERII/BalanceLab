// @vitest-environment node
import { BoardSession, type Frame } from '@balancelab/device';
import { SimTransport } from '@balancelab/simulator';
import { decodeBlrec, ReplayTransport, type Blrec } from '@balancelab/transport';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { createConnectionStore } from '../connection/connection.ts';
import type { ConnectionPath, PathId } from '../connection/paths.ts';
import { replayFromFile } from '../connection/standardPaths.ts';
import { createRecordingStore, recordingFileName, type SaveFile } from './recording.ts';

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const STARTED = new Date('2026-12-24T19:07:05.123Z');

function rig(save?: SaveFile) {
  const scheduler = new VirtualScheduler();
  const sims: SimTransport[] = [];
  const files: { bytes: Uint8Array; name: string }[] = [];
  const simulator: ConnectionPath = {
    id: 'simulator',
    availability: { available: true },
    createTransport: () => {
      const sim = new SimTransport({ scheduler, seed: 3, profile: { noiseRaw: 3 } });
      sim.board.setLoad([18, 17, 20, 19]);
      sims.push(sim);
      return sim;
    },
  };
  const replay: ConnectionPath = {
    id: 'replay',
    availability: { available: true },
    needsFile: true,
    createTransport: async (file) => {
      const { recording } = await replayFromFile(file);
      return new ReplayTransport(recording, { scheduler });
    },
  };
  const connection = createConnectionStore({
    paths: [simulator, replay],
    nowMs: () => scheduler.now(),
    createSession: (transport, playback) =>
      new BoardSession({
        transport,
        scheduler,
        ...(playback === undefined ? {} : { playback }),
        calibrationCache: { get: () => undefined, set: () => undefined },
      }),
  });
  const recording = createRecordingStore({
    connection,
    appVersion: 'test',
    now: () => STARTED,
    saveFile:
      save ??
      ((bytes, name) => {
        files.push({ bytes, name });
        return Promise.resolve('saved');
      }),
  });
  const run = async (ms: number) => {
    for (let t = 0; t < ms; t++) {
      scheduler.advance(1);
      await flush();
    }
  };
  const connect = async (id: PathId, file?: Blob) => {
    const done = connection.getState().connect(id, file);
    if (id === 'replay') await new Promise((r) => setImmediate(r)); // the file is read off the clock
    await run(id === 'replay' ? 1 : 400);
    await done;
  };
  return { connection, recording, sims, files, run, connect };
}

async function decoded(bytes: Uint8Array | undefined): Promise<Blrec> {
  const r = await decodeBlrec(bytes ?? new Uint8Array());
  if (!r.ok) throw r.error;
  return r.value;
}

describe('recording store (REC-01)', () => {
  it('records nothing without a streaming board', async () => {
    const { recording, connection, connect } = rig();
    recording.getState().start();
    expect(recording.getState().status).toBe('idle');
    await connect('simulator');
    recording.getState().start();
    expect(recording.getState()).toMatchObject({
      status: 'recording',
      startedAt: STARTED,
      interrupted: false,
    });
    await connection.getState().disconnect();
  });

  it('saves a .blrec with its metadata, and keeps the copy', async () => {
    const { recording, files, run, connect } = rig();
    await connect('simulator');
    recording.getState().start();
    await run(500);
    recording.getState().stop();
    expect(recording.getState().status).toBe('unsaved');
    await recording.getState().save();
    expect(recording.getState()).toMatchObject({ status: 'saved', failed: false });
    expect(files[0]?.name).toBe('balancelab-2026-12-24T19-07-05Z.blrec');
    const file = await decoded(files[0]?.bytes);
    expect(file.header).toMatchObject({
      app: { name: 'BalanceLab', version: 'test' },
      transport: 'sim',
      device: { name: 'Nintendo RVL-WBC-01' },
      startedAt: STARTED.toISOString(),
    });
    expect(file.header.calibration).toMatch(/^[0-9a-f]{48}$/);
    expect(file.header.device.address).toBeUndefined();
    expect(file.records.length).toBeGreaterThan(30);
    await recording.getState().save(); // "Save again": a browser can lose a download
    expect(files).toHaveLength(2);
  });

  it('record, save, reopen and replay give the same frames', async () => {
    const { connection, recording, files, run, connect } = rig();
    await connect('simulator');
    const live: Frame[] = [];
    connection.getState().session?.onFrame((f) => live.push(f));
    recording.getState().start();
    await run(600);
    recording.getState().stop();
    const count = live.length;
    await recording.getState().save();

    const replayed: Frame[] = [];
    const unsubscribe = connection.subscribe((s, prev) => {
      if (s.session !== prev.session) s.session?.onFrame((f) => replayed.push(f));
    });
    await connect('replay', new Blob([(files[0]?.bytes ?? new Uint8Array()) as BlobPart]));
    expect(connection.getState()).toMatchObject({ pathId: 'replay', phase: 'streaming' });
    await run(700);
    unsubscribe();
    expect(connection.getState()).toMatchObject({ phase: 'ended', interrupted: false });
    expect(count).toBeGreaterThan(30);
    const content = (f: Frame) => ({ ...f, seq: 0 });
    expect(replayed.map(content)).toEqual(live.slice(0, count).map(content));
  });

  it('marks a lost connection, in the file and again on replay', async () => {
    const { connection, recording, sims, files, run, connect } = rig();
    await connect('simulator');
    recording.getState().start();
    await run(100);
    sims[0]?.board.powerOff();
    await run(700);
    expect(recording.getState().interrupted).toBe(true);
    recording.getState().stop(); // stopped while the board is still away
    await recording.getState().save();
    expect((await decoded(files[0]?.bytes)).header.interrupted).toBe(true);
    await connect('replay', new Blob([(files[0]?.bytes ?? new Uint8Array()) as BlobPart]));
    expect(connection.getState().interrupted).toBe(true);
  });

  it('keeps recording through a reconnection', async () => {
    const { recording, sims, run, connect } = rig();
    await connect('simulator');
    recording.getState().start();
    sims[0]?.board.powerOff();
    await run(3000);
    recording.getState().stop();
    const records = recording.getState().recording?.records ?? [];
    expect(records.filter((r) => r.dir === 'in').at(-1)?.t).toBeGreaterThan(2_500_000);
  });

  it('a storage error keeps the recording, and saving again works', async () => {
    let broken = true;
    const saved: Uint8Array[] = [];
    const { recording, run, connect } = rig((bytes) => {
      if (broken) return Promise.reject(new Error('disk full'));
      saved.push(bytes);
      return Promise.resolve('saved');
    });
    await connect('simulator');
    recording.getState().start();
    await run(200);
    recording.getState().stop();
    const copy = recording.getState().recording;
    await recording.getState().save();
    expect(recording.getState()).toMatchObject({ status: 'unsaved', failed: true });
    expect(recording.getState().recording).toBe(copy);
    broken = false;
    await recording.getState().save();
    expect(recording.getState()).toMatchObject({ status: 'saved', failed: false });
    expect((await decoded(saved[0])).records).toEqual(copy?.records);
  });

  it('a cancelled save dialog is not a failure and loses nothing', async () => {
    const { recording, run, connect } = rig(() => Promise.resolve('cancelled'));
    await connect('simulator');
    recording.getState().start();
    await run(50);
    recording.getState().stop();
    await recording.getState().save();
    expect(recording.getState()).toMatchObject({ status: 'unsaved', failed: false });
    expect(recording.getState().recording).not.toBeNull();
  });

  it('keeps the recording when the board is disconnected or another path is chosen', async () => {
    const { connection, recording, run, connect } = rig();
    await connect('simulator');
    recording.getState().start();
    await run(200);
    await connection.getState().disconnect();
    expect(recording.getState().status).toBe('unsaved');
    expect(recording.getState().recording?.records.length).toBeGreaterThan(10);
  });

  it('never overwrites an unsaved recording; discard is explicit', async () => {
    const { recording, run, connect } = rig();
    await connect('simulator');
    recording.getState().start();
    await run(50);
    recording.getState().stop();
    const copy = recording.getState().recording;
    recording.getState().start();
    expect(recording.getState()).toMatchObject({ status: 'unsaved', recording: copy });
    recording.getState().discard();
    expect(recording.getState()).toMatchObject({ status: 'idle', recording: null });
    recording.getState().start();
    recording.getState().discard(); // only a stopped recording can be discarded
    expect(recording.getState().status).toBe('recording');
  });

  it('does not record a replay', async () => {
    const { recording, files, run, connect } = rig();
    await connect('simulator');
    recording.getState().start();
    await run(200);
    recording.getState().stop();
    await recording.getState().save();
    await connect('replay', new Blob([(files[0]?.bytes ?? new Uint8Array()) as BlobPart]));
    recording.getState().start();
    expect(recording.getState().status).toBe('saved');
  });
});

describe('recordingFileName', () => {
  it('is a date and time only: no name, valid on every OS', () => {
    expect(recordingFileName('2026-12-24T19:07:05.123Z')).toBe(
      'balancelab-2026-12-24T19-07-05Z.blrec',
    );
  });
});
