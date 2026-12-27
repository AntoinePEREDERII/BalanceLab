// @vitest-environment node
import { BoardSession } from '@balancelab/device';
import {
  SimTransport,
  VirtualBoard,
  VirtualLink,
  type BoardProfile,
  type VirtualLinkOptions,
} from '@balancelab/simulator';
import { LinkTransport, type LinkPort, type Transport } from '@balancelab/transport';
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

/** A Link path over the virtual Link: the serial port is a direct pipe to it. */
function virtualLinkPath(
  scheduler: VirtualScheduler,
  options: Partial<Omit<VirtualLinkOptions, 'scheduler'>>,
): ConnectionPath {
  return {
    id: 'link',
    availability: { available: true },
    createTransport: () => {
      const board = new VirtualBoard({ scheduler, seed: 7 });
      const link = new VirtualLink({ scheduler, boards: [board], seed: 3, ...options });
      const data = new Set<(bytes: Uint8Array) => void>();
      link.onData((bytes) => {
        for (const l of [...data]) l(bytes);
      });
      const port: LinkPort = {
        open: () => Promise.resolve(),
        write: (bytes) => {
          link.write(bytes);
          return Promise.resolve();
        },
        onData: (listener) => {
          data.add(listener);
          return () => data.delete(listener);
        },
        onLost: () => () => undefined,
        close: () => Promise.resolve(),
      };
      return new LinkTransport({ kind: 'link-webserial', port, scheduler });
    },
  };
}

function rig(
  options: {
    profile?: Partial<BoardProfile>;
    extra?: (scheduler: VirtualScheduler) => ConnectionPath[];
  } = {},
) {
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
    paths: [simulator, ...(options.extra?.(scheduler) ?? [])],
    createSession: (transport, _playback, mode) =>
      new BoardSession({
        transport,
        scheduler,
        ...(mode === undefined ? {} : { mode }),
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
    const { store, connect } = rig({ extra: () => [link] });
    await connect('link', 1);
    expect(store.getState()).toMatchObject({
      pathId: 'link',
      phase: 'failed',
      problem: 'link-not-found',
      session: null,
    });
  });

  it('a Link with an old firmware fails with link-firmware-outdated (#96)', async () => {
    const { store, connect } = rig({
      extra: (scheduler) => [
        virtualLinkPath(scheduler, { firmwareVersion: { major: 0, minor: 0, patch: 9 } }),
      ],
    });
    await connect('link', 400);
    expect(store.getState()).toMatchObject({
      pathId: 'link',
      phase: 'failed',
      problem: 'link-firmware-outdated',
    });
  });

  it('a Link speaking a newer protocol fails with link-app-outdated (#96)', async () => {
    const { store, connect } = rig({
      extra: (scheduler) => [virtualLinkPath(scheduler, { protocolVersion: 2 })],
    });
    await connect('link', 400);
    expect(store.getState()).toMatchObject({ phase: 'failed', problem: 'link-app-outdated' });
  });

  it('a Link that never answers fails with link-not-found', async () => {
    const { store, connect } = rig({
      extra: (scheduler) => [virtualLinkPath(scheduler, { faults: { silent: true } })],
    });
    await connect('link', 5000);
    expect(store.getState()).toMatchObject({ phase: 'failed', problem: 'link-not-found' });
  });

  it('a silent board fails with board-not-answering and closes the transport', async () => {
    const silent = new SilentTransport();
    const bluetooth: ConnectionPath = {
      id: 'bluetooth',
      availability: { available: true },
      createTransport: () => silent,
    };
    const { store, connect } = rig({ extra: () => [bluetooth] });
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
    const { store, connect } = rig({ extra: () => [off] });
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
    const { store, connect } = rig({ extra: () => [replay] });
    const file = new Blob(['nope']);
    await connect('replay', 1, file);
    expect(received).toBe(file);
    expect(store.getState().problem).toBe('recording-invalid');
  });

  it('passes the chosen serial port to a path that offers choices (#117)', async () => {
    let received: string | undefined;
    const link: ConnectionPath = {
      id: 'link',
      availability: { available: true },
      listChoices: () => Promise.resolve([{ id: '/dev/ttyUSB0', label: 'USB Serial' }]),
      createTransport: (_file, choice) => {
        received = choice;
        throw new ConnectionProblemError('link-not-found', 'gone');
      },
    };
    const { store } = rig({ extra: () => [link] });
    await store.getState().connect('link', undefined, '/dev/ttyUSB0');
    expect(received).toBe('/dev/ttyUSB0');
    expect(store.getState().problem).toBe('link-not-found');
    received = undefined;
    await store.getState().restart();
    expect(received).toBe('/dev/ttyUSB0');
  });
  describe('reporting mode for the diagnostics view (#44, PRT-09)', () => {
    it('asks for 0x34 by default', async () => {
      const { store, sims, connect } = rig();
      expect(store.getState().dataMode).toBe(0x34);
      await connect('simulator');
      expect(sims[0]?.board.mode).toBe(0x34);
    });

    it('switches the running session to 0x32 and back, connecting again', async () => {
      const { store, sims, run } = rig();
      const done = store.getState().connect('simulator');
      await run(400);
      await done;
      const switching = store.getState().setDataMode(0x32);
      await run(400);
      await switching;
      expect(store.getState()).toMatchObject({ dataMode: 0x32, phase: 'streaming' });
      expect(sims).toHaveLength(2);
      expect(sims[1]?.board.mode).toBe(0x32);
      const battery: (number | undefined)[] = [];
      store.getState().session?.onFrame((f) => battery.push(f.batteryRaw));
      await run(50);
      expect(battery.length).toBeGreaterThan(0);
      expect(battery.every((b) => b === undefined)).toBe(true);
      const back = store.getState().setDataMode(0x34);
      await run(400);
      await back;
      expect(sims[2]?.board.mode).toBe(0x34);
    });

    it('only records the mode when nothing is connected', async () => {
      const { store, sims } = rig();
      await store.getState().setDataMode(0x32);
      expect(store.getState()).toMatchObject({ dataMode: 0x32, phase: 'idle' });
      expect(sims).toHaveLength(0);
    });

    it('keeps the transport of the path for the diagnostics view', async () => {
      const { store, sims, connect } = rig();
      await connect('simulator');
      expect(store.getState().transport).toBe(sims[0]);
      await store.getState().disconnect();
      expect(store.getState().transport).toBeNull();
    });
  });
});
