// @vitest-environment node
import { BoardSession } from '@balancelab/device';
import { SimTransport, type BoardProfile } from '@balancelab/simulator';
import type { Transport } from '@balancelab/transport';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { createConnectionStore, type ConnectionPhase } from './connection.ts';
import type { ConnectionPath, PathId } from './paths.ts';
import { ConnectionProblemError } from './problems.ts';

/** Lets pending promise continuations run; no real time passes. */
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

/** A transport that opens but never answers: the board is silent. */
class SilentTransport implements Transport {
  readonly kind = 'sim' as const;
  readonly info = { adapter: 'Silent' };
  closed = 0;
  open() {
    return Promise.resolve();
  }
  close() {
    this.closed++;
    return Promise.resolve();
  }
  send() {
    return Promise.resolve();
  }
  /** Silent: the listeners are never called. */
  onReport() {
    return () => undefined;
  }
  onState() {
    return () => undefined;
  }
}

function rig(options: { profile?: Partial<BoardProfile>; extra?: ConnectionPath[] } = {}) {
  const scheduler = new VirtualScheduler();
  const sims: SimTransport[] = [];
  const simulator: ConnectionPath = {
    id: 'simulator',
    availability: { available: true },
    createTransport: () => {
      const sim = new SimTransport({
        scheduler,
        seed: 1,
        ...(options.profile === undefined ? {} : { profile: options.profile }),
      });
      sims.push(sim);
      return sim;
    },
  };
  const store = createConnectionStore({
    paths: [simulator, ...(options.extra ?? [])],
    createSession: (transport) =>
      new BoardSession({
        transport,
        scheduler,
        calibrationCache: { get: () => undefined, set: () => undefined },
      }),
  });
  const phases: ConnectionPhase[] = [];
  store.subscribe((s, prev) => {
    if (s.phase !== prev.phase) phases.push(s.phase);
  });
  const run = async (ms: number) => {
    for (let t = 0; t < ms; t++) {
      scheduler.advance(1);
      await flush();
    }
  };
  const connect = async (id: PathId, ms = 400, file?: Blob) => {
    const done = store.getState().connect(id, file);
    await run(ms);
    await done;
  };
  return { store, sims, phases, run, connect };
}

describe('connection store (spec §7.1, §11)', () => {
  it('connects to the simulator: connecting, initialising, then streaming', async () => {
    const { store, phases, connect } = rig();
    await connect('simulator');
    const s = store.getState();
    expect(phases).toEqual(['connecting', 'initialising', 'streaming']);
    expect(s).toMatchObject({
      pathId: 'simulator',
      phase: 'streaming',
      problem: null,
      info: { adapter: 'Simulator' },
      lowBattery: false,
      interrupted: false,
    });
    expect(s.session).not.toBeNull();
  });

  it('a path that throws a known problem fails with that problem', async () => {
    const link: ConnectionPath = {
      id: 'link',
      availability: { available: true },
      createTransport: () => {
        throw new ConnectionProblemError('link-not-found', 'no serial port');
      },
    };
    const { store, connect } = rig({ extra: [link] });
    await connect('link', 1);
    expect(store.getState()).toMatchObject({
      pathId: 'link',
      phase: 'failed',
      problem: 'link-not-found',
      session: null,
    });
  });

  it('a silent board fails with board-not-answering and closes the transport', async () => {
    const silent = new SilentTransport();
    const bluetooth: ConnectionPath = {
      id: 'bluetooth',
      availability: { available: true },
      createTransport: () => silent,
    };
    const { store, connect } = rig({ extra: [bluetooth] });
    await connect('bluetooth', 3000);
    expect(store.getState()).toMatchObject({ phase: 'failed', problem: 'board-not-answering' });
    expect(silent.closed).toBeGreaterThan(0);
  });

  it('an invalid calibration ends blocked, with the calibration problem', async () => {
    const { store, connect } = rig({
      profile: {
        calibration: {
          kg0: [1500, 1600, 1550, 1650],
          kg17: [1500, 3290, 3255, 3340],
          kg34: [4910, 4985, 4965, 5040],
        },
      },
    });
    await connect('simulator');
    expect(store.getState()).toMatchObject({ phase: 'blocked', problem: 'calibration-blocked' });
  });

  it('a lost connection shows reconnecting and marks the session interrupted', async () => {
    const { store, sims, phases, connect, run } = rig();
    await connect('simulator');
    sims[0]?.board.powerOff();
    await run(700);
    expect(store.getState()).toMatchObject({ phase: 'reconnecting', interrupted: true });
    await run(2000);
    expect(store.getState().phase).toBe('streaming');
    expect(store.getState().interrupted).toBe(true);
    expect(phases).toContain('reconnecting');
  });

  it('reports a low battery (PRT-20)', async () => {
    const { store, connect } = rig({ profile: { batteryRaw: 0x69, statusBattery: 0x30 } });
    await connect('simulator');
    expect(store.getState().lowBattery).toBe(true);
  });

  it('disconnect stops the session and closes the transport', async () => {
    const { store, sims, connect } = rig();
    await connect('simulator');
    await store.getState().disconnect();
    expect(store.getState()).toMatchObject({ pathId: null, phase: 'idle', session: null });
    expect(sims[0]?.state).toBe('disconnected');
  });

  it('connecting again stops the previous session first', async () => {
    const { store, sims, connect } = rig();
    await connect('simulator');
    const first = store.getState().session;
    await connect('simulator');
    expect(sims).toHaveLength(2);
    expect(sims[0]?.state).toBe('disconnected');
    expect(first?.state).toBe('stopped');
    expect(store.getState().phase).toBe('streaming');
  });

  it('refuses an unknown or unavailable path', async () => {
    const off: ConnectionPath = {
      id: 'link',
      availability: { available: false, reason: 'browser-unsupported' },
      createTransport: () => new SilentTransport(),
    };
    const { store, connect } = rig({ extra: [off] });
    await connect('link', 1);
    expect(store.getState().phase).toBe('idle');
    await connect('replay', 1);
    expect(store.getState().phase).toBe('idle');
  });

  it('passes the chosen file to a path that needs one', async () => {
    let received: Blob | undefined;
    const replay: ConnectionPath = {
      id: 'replay',
      availability: { available: true },
      needsFile: true,
      createTransport: (file) => {
        received = file;
        throw new ConnectionProblemError('recording-invalid', 'not a .blrec');
      },
    };
    const { store, connect } = rig({ extra: [replay] });
    const file = new Blob(['nope']);
    await connect('replay', 1, file);
    expect(received).toBe(file);
    expect(store.getState().problem).toBe('recording-invalid');
  });
});
