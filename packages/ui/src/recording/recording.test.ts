// @vitest-environment node
import { BoardSession, type Frame } from '@balancelab/device';
import { SimTransport, VirtualBoard, VirtualLink } from '@balancelab/simulator';
import {
  decodeBlrec,
  LinkTransport,
  ReplayTransport,
  type Blrec,
  type LinkPort,
  type Transport,
} from '@balancelab/transport';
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

/** A board behind the virtual Link, as the app would reach it with a known address. */
function virtualLinkTransport(scheduler: VirtualScheduler): Transport {
  const board = new VirtualBoard({ scheduler, seed: 7 });
  const link = new VirtualLink({ scheduler, boards: [board], seed: 3 });
  const port: LinkPort = {
    open: () => Promise.resolve(),
    write: (bytes) => {
      link.write(bytes);
      return Promise.resolve();
    },
    onData: (listener) => {
      link.onData(listener);
      return () => undefined;
    },
    onLost: () => () => undefined,
    close: () => Promise.resolve(),
  };
  const boardAddress = board.profile.address;
  return new LinkTransport({ kind: 'link-webserial', port, scheduler, boardAddress });
}

function rig(save?: SaveFile, extra?: (scheduler: VirtualScheduler) => ConnectionPath) {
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
    paths: [simulator, replay, ...(extra === undefined ? [] : [extra(scheduler)])],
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

describe('recording from the start of the connection (#126)', () => {
  const blob = (bytes: Uint8Array | undefined) =>
    new Blob([(bytes ?? new Uint8Array()) as BlobPart]);
  const hex = (r: { bytes: Uint8Array }) => Buffer.from(r.bytes).toString('hex');

  /** The Link path over any transport. */
  const path =
    (create: (scheduler: VirtualScheduler) => Transport) =>
    (scheduler: VirtualScheduler): ConnectionPath => ({
      id: 'link',
      availability: { available: true },
      createTransport: () => create(scheduler),
    });

  it('is off by default', async () => {
    const { recording, connect } = rig();
    await connect('simulator');
    expect(recording.getState()).toMatchObject({ fromStart: false, status: 'idle' });
  });

  it('holds the handshake, and replays into the same frames as the live session', async () => {
    const { connection, recording, files, run, connect } = rig();
    recording.getState().setFromStart(true);
    const live: Frame[] = [];
    const replayed: Frame[] = [];
    let into = live;
    connection.subscribe((s, prev) => {
      if (s.session !== prev.session) s.session?.onFrame((f) => into.push(f));
    });
    await connect('simulator');
    expect(recording.getState().status).toBe('recording');
    await run(600);
    recording.getState().stop();
    const count = live.length;
    await recording.getState().save();

    const { header, records } = await decoded(files[0]?.bytes);
    const at = (dir: string, prefix: string) =>
      records.findIndex((r) => r.dir === dir && hex(r).startsWith(prefix));
    expect(at('out', '15')).toBe(0); // PRT-24: the status request comes first
    expect(at('in', '20')).toBeGreaterThan(0); // PRT-26
    expect(at('out', '17')).toBeGreaterThan(at('in', '20')); // PRT-27: register reads
    const answers = records.filter((r) => r.dir === 'in' && hex(r).startsWith('21'));
    expect(answers.some((r) => hex(r).includes('0000a4200402'))).toBe(true); // PRT-04
    expect(header.calibration).toMatch(/^[0-9a-f]{48}$/);
    // PRT-05: the block of the header is the one the board sent, split over the 0x21 reports.
    expect(answers.map((r) => hex(r).slice(12)).join('')).toContain(header.calibration);
    expect(header.device.address).toBeUndefined();

    into = replayed;
    await connect('replay', blob(files[0]?.bytes));
    await run(1500);
    expect(connection.getState().phase).toBe('ended');
    expect(count).toBeGreaterThan(30);
    const content = (f: Frame) => ({ ...f, seq: 0 });
    expect(replayed.map(content)).toEqual(live.slice(0, count).map(content));
  });

  it('keeps a connection that failed, with no calibration', async () => {
    const silent: Transport = {
      kind: 'bt-hid',
      info: { adapter: 'Silent' },
      open: () => Promise.resolve(),
      close: () => Promise.resolve(),
      send: () => Promise.resolve(),
      onReport: () => () => undefined,
      onState: () => () => undefined,
    };
    const { connection, recording, files, run } = rig(
      undefined,
      path(() => silent),
    );
    recording.getState().setFromStart(true);
    const done = connection.getState().connect('link');
    await run(5000);
    await done;
    expect(connection.getState().phase).toBe('failed');
    expect(recording.getState().status).toBe('unsaved');
    await recording.getState().save();
    const { header, records } = await decoded(files[0]?.bytes);
    expect(header.calibration).toBeNull();
    expect(records.length).toBeGreaterThan(0);
    expect(records.every((r) => r.dir === 'out')).toBe(true);
  });

  it('keeps a cancelled connection', async () => {
    const { connection, recording, run } = rig();
    recording.getState().setFromStart(true);
    const done = connection.getState().connect('simulator');
    await run(5);
    await connection.getState().disconnect();
    await run(10);
    await done;
    expect(recording.getState().status).toBe('unsaved');
  });

  it('forgets a connection that never reached a board, so the next try is recorded', async () => {
    let refuse = true;
    const { connection, recording, run } = rig(
      undefined,
      path((scheduler) => {
        const sim = new SimTransport({ scheduler, seed: 3 });
        const open = sim.open.bind(sim);
        sim.open = (signal) => (refuse ? Promise.reject(new Error('no board')) : open(signal));
        return sim;
      }),
    );
    recording.getState().setFromStart(true);
    const attempt = async () => {
      const done = connection.getState().connect('link');
      await run(400);
      await done;
    };
    await attempt();
    expect(connection.getState().phase).toBe('failed');
    expect(recording.getState()).toMatchObject({ status: 'idle', recording: null });
    refuse = false;
    await attempt();
    expect(recording.getState().status).toBe('recording');
  });

  it('never replaces an unsaved recording', async () => {
    const { connection, recording, connect } = rig();
    recording.getState().setFromStart(true);
    await connect('simulator');
    await connection.getState().disconnect();
    const copy = recording.getState().recording;
    expect(copy).not.toBeNull();
    await connect('simulator');
    expect(recording.getState()).toMatchObject({ status: 'unsaved', recording: copy });
  });

  it('does not record a replay', async () => {
    const { recording, files, run, connect } = rig();
    recording.getState().setFromStart(true);
    await connect('simulator');
    await run(100);
    recording.getState().stop();
    await recording.getState().save();
    await connect('replay', blob(files[0]?.bytes));
    expect(recording.getState().status).toBe('saved');
  });

  it('writes the firmware version of the Link, known only after it answers', async () => {
    const { recording, run, connection } = rig(
      undefined,
      path((scheduler) => virtualLinkTransport(scheduler)),
    );
    recording.getState().setFromStart(true);
    const done = connection.getState().connect('link');
    await run(3000);
    await done;
    expect(connection.getState().phase).toBe('streaming');
    recording.getState().stop();
    const header = recording.getState().recording?.header;
    expect(header?.device.linkFirmware).toMatch(/^\d+\.\d+\.\d+$/);
    expect(header?.device.address).toBeUndefined();
    expect(header?.calibration).toMatch(/^[0-9a-f]{48}$/);
  });
});

describe('recordingFileName', () => {
  it('is a date and time only: no name, valid on every OS', () => {
    expect(recordingFileName('2026-12-24T19:07:05.123Z')).toBe(
      'balancelab-2026-12-24T19-07-05Z.blrec',
    );
  });
});
