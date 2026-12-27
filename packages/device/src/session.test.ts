import {
  DEFAULT_PROFILE,
  PRT15_LITERATURE_TIMING,
  SimTransport,
  startScenario,
  type BoardProfile,
} from '@balancelab/simulator';
import {
  recordTransport,
  ReplayTransport,
  SessionRecorder,
  type RawReport,
  type Transport,
  type TransportState,
} from '@balancelab/transport';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { parseCalibrationRead } from '@balancelab/protocol';
import { describe, expect, it } from 'vitest';
import { MemoryCalibrationCache } from './calibration-cache.ts';
import type { Frame } from './frame.ts';
import {
  BoardSession,
  DeviceError,
  type BoardSessionOptions,
  type SessionEvent,
  type SessionState,
} from './session.ts';

/** Lets pending promise continuations run; no real time passes. */
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

/**
 * Wraps a transport to drop, change or inject input reports, and to count
 * what the host sends: the faults of spec §11 without touching the board.
 */
class FaultyTransport implements Transport {
  readonly kind;
  readonly info;
  map: (bytes: Uint8Array) => Uint8Array | null = (b) => b;
  readonly sent: Uint8Array[] = [];
  readonly opens: number[] = [];
  readonly #listeners = new Set<(r: RawReport) => void>();

  constructor(
    readonly inner: Transport,
    private readonly now: () => number,
  ) {
    this.kind = inner.kind;
    this.info = inner.info;
    inner.onReport((r) => {
      const bytes = this.map(r.bytes);
      if (bytes !== null) for (const l of this.#listeners) l({ ...r, bytes });
    });
  }
  /** Extra work before each open, such as a slow Bluetooth or serial open. */
  beforeOpen: () => Promise<void> = () => Promise.resolve();
  /** Extra work after the inner open, before open() resolves (a link that settles). */
  afterOpen: () => Promise<void> = () => Promise.resolve();
  async open(signal?: AbortSignal) {
    this.opens.push(this.now());
    await this.beforeOpen();
    await this.inner.open(signal);
    await this.afterOpen();
  }
  close() {
    return this.inner.close();
  }
  send(bytes: Uint8Array) {
    this.sent.push(bytes);
    return this.inner.send(bytes);
  }
  onReport(l: (r: RawReport) => void) {
    this.#listeners.add(l);
    return () => this.#listeners.delete(l);
  }
  onState(l: (s: TransportState) => void) {
    return this.inner.onState(l);
  }
  inject(bytes: Uint8Array, tUs: number) {
    for (const l of this.#listeners) l({ bytes, tUs, clock: 'js' });
  }
}

interface RigOptions {
  profile?: Partial<BoardProfile>;
  session?: Partial<BoardSessionOptions>;
  seed?: number;
}

function rig(options: RigOptions = {}) {
  const scheduler = new VirtualScheduler();
  const sim = new SimTransport({
    scheduler,
    ...(options.profile === undefined ? {} : { profile: options.profile }),
    seed: options.seed ?? 1,
  });
  const transport = new FaultyTransport(sim, () => scheduler.now());
  const session = new BoardSession({ transport, scheduler, ...options.session });
  const frames: Frame[] = [];
  const events: SessionEvent[] = [];
  const states: SessionState[] = [];
  session.onFrame((f) => frames.push(f));
  session.onEvent((e) => events.push(e));
  session.onState((s) => states.push(s));
  /** Advances the virtual clock in 1 ms steps, letting promises settle between them. */
  const run = async (ms: number) => {
    for (let t = 0; t < ms; t++) {
      scheduler.advance(1);
      await flush();
    }
  };
  const start = async (ms = 200) => {
    const started = session.start();
    await run(ms);
    await started;
  };
  return {
    scheduler,
    sim,
    board: sim.board,
    transport,
    session,
    frames,
    events,
    states,
    run,
    start,
  };
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ');
const sentIds = (t: FaultyTransport) => t.sent.map((b) => b[0]);

describe('BoardSession happy path (BRD-01)', () => {
  it('initialises, reads the calibration, sets mode 0x34 and the LED, then streams', async () => {
    const { session, states, board, frames, run, start, events } = rig();
    await start();
    expect(states).toEqual(['connecting', 'initialising', 'streaming']);
    expect(session.calibration).toEqual(DEFAULT_PROFILE.calibration);
    expect([board.mode, board.continuous]).toEqual([0x34, true]); // PRT-09, PRT-23
    expect(board.leds[0]).toBe(true); // PRT-10
    expect(events).toContainEqual({ type: 'battery', statusBattery: 0xc0, lowBattery: false });
    const before = frames.length;
    await run(100);
    expect(frames.length - before).toBe(10);
    expect(frames.map((f) => f.seq)).toEqual(frames.map((_, i) => i));
  });

  it('sends the dossier init sequence in order (PRT-32)', async () => {
    const { transport, start } = rig();
    await start();
    expect(transport.sent.map(hex).map((h) => h.slice(0, 20))).toEqual([
      '15 00',
      '16 04 a4 00 f0 01 55',
      '16 04 a4 00 fb 01 00',
      '17 04 a4 00 fa 00 06',
      '17 04 a4 00 20 00 20',
      '17 04 a4 00 60 00 02',
      '12 04 34',
      '11 10',
    ]);
  });

  it('frames match hand-computed values for a known calibration and load', async () => {
    const { board, frames, run, start } = rig();
    // Default synthetic calibration: TR 1500/3200/4910, BR 1600/3290/4985, TL 1550/3255/4965, BL 1650/3340/5040.
    board.setLoad([8.5, 17, 34, 0]);
    await start();
    await run(10);
    const f = frames.at(-1);
    expect(f?.raw).toEqual([2350, 3290, 4965, 1650]);
    expect(f?.kg).toEqual([8.5, 17, 34, 0]);
    expect(f?.totalKg).toBe(59.5);
    // x = 216.5 · ((8.5 + 17) − (34 + 0)) / 59.5; y = 114 · ((8.5 + 34) − (17 + 0)) / 59.5
    expect(f?.cop?.xMm).toBeCloseTo(-30.928571, 5);
    expect(f?.cop?.yMm).toBeCloseTo(48.857143, 5);
    expect(f).toMatchObject({ button: false, temperatureRaw: 0x1a, batteryRaw: 0x83, flags: {} });
  });

  it('no COP below copMinKg (spec §6.4)', async () => {
    const { board, frames, run, start } = rig();
    board.setLoad([0.2, 0.2, 0.2, 0.2]);
    await start();
    await run(10);
    expect(frames.at(-1)?.cop).toBeNull();
  });

  it('mode 0x32 carries no temperature or battery (PRT-09)', async () => {
    const { board, frames, run, start } = rig({ session: { mode: 0x32 } });
    await start();
    await run(20);
    expect(board.mode).toBe(0x32);
    expect(frames.at(-1)).not.toHaveProperty('temperatureRaw');
    expect(frames.at(-1)).not.toHaveProperty('batteryRaw');
  });

  it('front button: events on change, carried in frames (PRT-11)', async () => {
    const { board, frames, events, run, start } = rig();
    await start();
    board.setButton(true);
    await run(20);
    board.setButton(false);
    await run(20);
    expect(events.flatMap((e) => (e.type === 'button' ? [e.down] : []))).toEqual([true, false]);
    expect(frames.some((f) => f.button)).toBe(true);
    expect(frames.at(-1)?.button).toBe(false);
  });

  it('asks for a status periodically, and sets the mode again after an unsolicited status (PRT-23)', async () => {
    const { transport, events, run, start, scheduler } = rig({
      session: { statusIntervalMs: 1000 },
    });
    await start();
    const statusBefore = events.filter((e) => e.type === 'battery').length;
    await run(1010);
    expect(events.filter((e) => e.type === 'battery').length).toBe(statusBefore + 1);
    const modes = sentIds(transport).filter((id) => id === 0x12).length;
    transport.inject(
      Uint8Array.of(0x20, 0x00, 0x00, 0x13, 0x00, 0x00, 0x30),
      scheduler.now() * 1000,
    );
    await run(5);
    expect(sentIds(transport).filter((id) => id === 0x12).length).toBe(modes + 1);
    expect(events.at(-1)).toEqual({ type: 'battery', statusBattery: 0x30, lowBattery: true });
  });

  it('stop closes the transport and ends the frames; a stopped session can start again', async () => {
    const { session, sim, frames, run, start } = rig();
    await start();
    await session.stop();
    await session.stop();
    expect(sim.state).toBe('disconnected');
    const n = frames.length;
    await run(100);
    expect(frames.length).toBe(n);
    await start();
    expect(session.state).toBe('streaming');
    await expect(session.start()).rejects.toBeInstanceOf(DeviceError);
  });

  it('an aborted start rejects and leaves the session stopped', async () => {
    const { session } = rig();
    await expect(session.start(AbortSignal.abort())).rejects.toBeInstanceOf(Error);
    expect(session.state).toBe('stopped');
  });

  it('refuses a device that is not a board (PRT-04)', async () => {
    const { session, transport, run } = rig();
    transport.map = (b) => {
      if (b[0] === 0x21 && b[5] === 0xfa) {
        const c = Uint8Array.from(b);
        c[10] = 0x00; // ID byte 4: no longer 04 02
        return c;
      }
      return b;
    };
    const started = session.start();
    const result = expect(started).rejects.toMatchObject({ code: 'not-a-board' });
    await run(200);
    await result;
    expect(session.state).toBe('stopped');
  });
});

describe('BoardSession and the device rows of spec §11', () => {
  it('connection lost: silence > 500 ms → reconnecting, interrupted, back with gapBefore', async () => {
    const { board, session, states, events, frames, run, start } = rig();
    await start();
    board.powerOff(); // the board goes silent; the transport still looks open
    await run(400);
    expect(session.state).toBe('streaming');
    await run(200);
    expect(session.state).toBe('reconnecting');
    expect(events.some((e) => e.type === 'interrupted')).toBe(true);
    const n = frames.length;
    await run(1000); // 0.5 s backoff, then reopen and init
    expect(session.state).toBe('streaming');
    expect(states.slice(-3)).toEqual(['reconnecting', 'initialising', 'streaming']);
    await run(20);
    expect(frames[n]?.flags.gapBefore).toBe(true);
    expect(events).toContainEqual({ type: 'reconnected', attempts: 1 });
    expect(session.stats.reconnects).toBe(1);
  });

  it('connection lost: backoff doubles from 0.5 s and stops at 5 s', async () => {
    const { transport, session, run, start } = rig();
    await start();
    transport.map = () => null; // nothing gets through any more
    await run(40_000);
    expect(session.state).toBe('reconnecting');
    // Each failed attempt waits 1 s for the status answer (PRT-36), then the backoff.
    const waits = transport.opens.slice(1).map((t, i) => t - (transport.opens[i] ?? 0));
    expect(waits.slice(1, 6)).toEqual([2000, 3000, 5000, 6000, 6000]);
    await session.stop();
    expect(session.state).toBe('stopped');
  });

  it('stop during a slow reopen stays stopped: no more opens, no revival', async () => {
    const { board, scheduler, sim, transport, session, states, run, start } = rig();
    await start();
    transport.beforeOpen = () => new Promise((resolve) => scheduler.setTimeout(resolve, 300));
    board.powerOff();
    await run(600 + 500 + 100); // silence, backoff, then halfway through the reopen
    expect(session.state).toBe('reconnecting');
    const opens = transport.opens.length;
    await session.stop();
    await run(20_000);
    expect(session.state).toBe('stopped');
    expect(transport.opens).toHaveLength(opens);
    expect(sim.state).toBe('disconnected'); // the late open is closed again
    expect(states.at(-1)).toBe('stopped');
    expect(states.filter((s) => s === 'initialising')).toHaveLength(1);
  });

  it.each(['before', 'after'] as const)(
    'stop then start during a slow reopen (delay %s the inner open): the new session streams',
    async (where) => {
      const { board, scheduler, sim, transport, session, frames, run, start } = rig();
      await start();
      const slow = () => new Promise<void>((resolve) => scheduler.setTimeout(resolve, 300));
      if (where === 'before') transport.beforeOpen = slow;
      else transport.afterOpen = slow;
      board.powerOff();
      await run(600 + 500 + 100); // silence, backoff, then halfway through the reopen
      await session.stop();
      board.powerOn();
      await start(1000); // the old reopen settles first, then the new open (300 ms) and init
      expect(session.state).toBe('streaming');
      await run(20_000);
      expect(session.state).toBe('streaming');
      expect(sim.state).toBe('connected');
      const n = frames.length;
      await run(100);
      expect(frames.length).toBeGreaterThan(n);
    },
  );

  it('stop during a long backoff, then start: streaming again within a second', async () => {
    const { transport, session, run, start } = rig();
    await start();
    transport.map = () => null; // every attempt fails: the backoff grows to 5 s
    await run(20_000);
    expect(session.state).toBe('reconnecting');
    await session.stop();
    transport.map = (b) => b;
    await start(1000); // without waking the backoff, start() would wait up to 5 s
    expect(session.state).toBe('streaming');
  });

  it('stop during a slow first open: start rejects with stopped, nothing is sent', async () => {
    const { scheduler, sim, transport, session, run } = rig();
    transport.beforeOpen = () => new Promise((resolve) => scheduler.setTimeout(resolve, 300));
    const started = session.start();
    const outcome = started.then(
      () => 'resolved',
      (e: unknown) => (e instanceof DeviceError ? e.code : 'other'),
    );
    await run(100);
    await session.stop();
    await run(2000);
    expect(await outcome).toBe('stopped');
    expect(session.state).toBe('stopped');
    expect(transport.sent).toHaveLength(0);
    expect(sim.state).toBe('disconnected');
  });

  it('a reconnect that ends blocked is not counted as reconnected', async () => {
    const { board, transport, session, events, run, start } = rig({
      session: { calibrationCache: { get: () => undefined, set: () => undefined } },
    });
    await start();
    board.powerOff();
    // From now on the calibration reads go unanswered; the extension ID still answers.
    transport.map = (b) => (b[0] === 0x21 && b[5] !== 0xfa ? null : b);
    await run(600 + 500 + 4000);
    expect(session.state).toBe('blocked');
    expect(events).toContainEqual({ type: 'calibration-failed', reason: 'timeout' });
    expect(events.some((e) => e.type === 'reconnected')).toBe(false);
    expect(session.stats.reconnects).toBe(0);
  });

  it('connection lost: a transport that reports disconnected also triggers a reconnect', async () => {
    const { session, events, run, start } = rig({
      profile: { idlePowerOffMs: 2000 },
      session: { statusIntervalMs: 0 },
    });
    await start();
    await run(2100);
    expect(events.some((e) => e.type === 'interrupted')).toBe(true);
    await run(1000);
    expect(session.state).toBe('streaming');
  });

  it('invalid calibration: 3 attempts, then blocked with no frames', async () => {
    const bad = {
      kg0: [1500, 1600, 1550, 1650],
      kg17: [1500, 3290, 3255, 3340],
      kg34: [4910, 4985, 4965, 5040],
    } as const;
    const { session, transport, events, frames, run, start } = rig({
      profile: { calibration: { kg0: [...bad.kg0], kg17: [...bad.kg17], kg34: [...bad.kg34] } },
    });
    await start(400);
    expect(session.state).toBe('blocked');
    expect(transport.sent.filter((b) => b[0] === 0x17 && b[4] === 0x20)).toHaveLength(3);
    expect(events).toContainEqual({ type: 'calibration-failed', reason: 'bad-calibration' });
    await run(100);
    expect(frames).toHaveLength(0);
  });

  it('invalid calibration: the cached calibration for this address is used instead', async () => {
    const cache = new MemoryCalibrationCache();
    cache.set(DEFAULT_PROFILE.address.toUpperCase(), DEFAULT_PROFILE.calibration);
    const { session, events, frames, run, start } = rig({
      profile: { calibration: { kg0: [1, 1, 1, 1], kg17: [1, 1, 1, 1], kg34: [1, 1, 1, 1] } },
      session: { calibrationCache: cache },
    });
    await start(400);
    expect(session.state).toBe('streaming');
    expect(session.calibration).toEqual(DEFAULT_PROFILE.calibration);
    expect(events).toContainEqual({ type: 'calibration-from-cache', reason: 'bad-calibration' });
    await run(20);
    expect(frames.length).toBeGreaterThan(0);
  });

  it('missing calibration: lost answers are retried; success fills the cache', async () => {
    const cache = new MemoryCalibrationCache();
    const { session, transport, run } = rig({ session: { calibrationCache: cache } });
    let dropped = 0;
    transport.map = (b) => {
      if (b[0] === 0x21 && b[5] === 0x20 && dropped < 2) {
        dropped++;
        return null;
      }
      return b;
    };
    const started = session.start();
    await run(3000);
    await started;
    expect(session.state).toBe('streaming');
    expect(cache.get(DEFAULT_PROFILE.address)).toEqual(DEFAULT_PROFILE.calibration);
  });

  it('missing calibration: a read error counts as a failed attempt', async () => {
    const { session, transport, events, run } = rig();
    transport.map = (b) => {
      if (b[0] === 0x21 && b[5] === 0x20)
        return Uint8Array.of(0x21, 0, 0, 0xf7, 0x00, 0x20, ...new Array<number>(16).fill(0));
      return b;
    };
    const started = session.start();
    await run(1000);
    await started;
    expect(session.state).toBe('blocked');
    expect(events).toContainEqual({ type: 'calibration-failed', reason: 'read-error' });
  });

  it('PRT-34: a checksum mismatch is a warning, not a failure', async () => {
    const { session, transport, events, start } = rig();
    transport.map = (b) => {
      if (b[0] === 0x21 && b[5] === 0x30) {
        const c = Uint8Array.from(b);
        c[21] = (c[21] ?? 0) ^ 0xff; // last CRC byte
        return c;
      }
      return b;
    };
    await start();
    expect(session.state).toBe('streaming');
    expect(events).toContainEqual({ type: 'checksum-mismatch' });
  });

  it('low battery: extension byte 10 below the empty bar flags frames (PRT-20)', async () => {
    const { frames, run, start } = rig({ profile: { batteryRaw: 0x69 } });
    await start();
    await run(20);
    expect(frames.at(-1)?.flags.lowBattery).toBe(true);
  });

  it('low battery: status flag 0x01 flags frames and warns (PRT-26)', async () => {
    const { frames, events, run, start } = rig({ profile: { batteryLow: true } });
    await start();
    await run(20);
    expect(events).toContainEqual({ type: 'battery', statusBattery: 0xc0, lowBattery: true });
    expect(frames.at(-1)?.flags.lowBattery).toBe(true);
  });

  it('overload: total above the rated load flags frames and warns once (PRT-18)', async () => {
    const { board, frames, events, run, start } = rig({ session: { ratedLoadKg: 100 } });
    await start();
    board.setLoad([30, 30, 30, 30]);
    await run(50);
    expect(frames.at(-1)?.flags.overload).toBe(true);
    expect(events.filter((e) => e.type === 'overload')).toHaveLength(1);
  });

  it('values below the 0 kg point stay negative; extreme ones are flagged clamped', async () => {
    const { board, frames, run, start } = rig();
    await start();
    board.setLoad([-0.5, 10, 10, 10]);
    await run(20);
    expect(frames.at(-1)?.kg[0]).toBeCloseTo(-0.5, 1);
    expect(frames.at(-1)?.flags.clamped).toBeUndefined();
    board.setLoad([-3, 10, 10, 10]);
    await run(20);
    expect(frames.at(-1)?.kg[0]).toBeCloseTo(-3, 1);
    expect(frames.at(-1)?.flags.clamped).toBe(true);
  });

  it('irregular timing: gaps over 50 ms are flagged and counted, with a loss estimate', async () => {
    const { transport, session, frames, run, start } = rig({
      profile: { sampleJitterMs: 3 },
      seed: 5,
    });
    await start();
    await run(300);
    transport.map = (b) => (b[0] === 0x34 ? null : b);
    await run(120); // < 500 ms: no reconnect
    transport.map = (b) => b;
    await run(100);
    expect(session.state).toBe('streaming');
    const gaps = frames.filter((f) => f.flags.gapBefore === true);
    expect(gaps).toHaveLength(1);
    const s = session.stats;
    expect(s.gaps).toBe(1);
    expect(s.estimatedLost).toBeGreaterThanOrEqual(9);
    expect(s.estimatedLost).toBeLessThanOrEqual(14);
    expect(s.lossRate).toBeGreaterThan(0);
    expect(s.frames).toBe(frames.length);
    expect(s.maxIntervalMs).toBeGreaterThan(100);
    expect(s.meanIntervalMs).toBeGreaterThan(9);
  });
});

describe('BoardSession over the level 2 simulator models (#8)', () => {
  it('PRT-15 literature timing: frames keep their irregular intervals, no false gap', async () => {
    const { session, frames, run, start } = rig({ profile: { timing: PRT15_LITERATURE_TIMING } });
    await start(400);
    await run(10_000);
    expect(session.state).toBe('streaming');
    const dt = frames.slice(1).map((f, i) => (f.tUs - (frames[i]?.tUs ?? 0)) / 1000);
    expect(Math.min(...dt)).toBeLessThan(6);
    expect(Math.max(...dt)).toBeGreaterThan(26);
    expect(frames.some((f) => f.flags.gapBefore === true)).toBe(false); // every interval < 50 ms
  });

  it('bursts of lost reports show as gaps, counted in the stats', async () => {
    const { session, frames, run, start } = rig({
      profile: { loss: { probability: 0, burstEnter: 0.02, burstExit: 0.1 } },
      seed: 6,
    });
    await start(400);
    await run(10_000);
    expect(session.state).toBe('streaming'); // bursts of ~100 ms stay under the 500 ms silence
    expect(frames.filter((f) => f.flags.gapBefore === true).length).toBeGreaterThan(3);
    expect(session.stats.gaps).toBeGreaterThan(3);
  });

  it('a radio dropout longer than the silence threshold: interrupted, then reconnected', async () => {
    const { session, events, run, start } = rig({
      profile: { dropouts: [{ startMs: 1000, durationMs: 1500 }] },
    });
    await start(400);
    await run(5000);
    expect(events.some((e) => e.type === 'interrupted')).toBe(true);
    expect(events.some((e) => e.type === 'reconnected')).toBe(true);
    expect(session.state).toBe('streaming');
  });

  it('battery drain: frames turn low-battery once byte 10 falls below the empty bar (PRT-20)', async () => {
    const { frames, run, start } = rig({
      profile: { batteryRaw: 0x6c, batteryDrainRawPerMin: 1, statusBattery: 0x6c },
    });
    await start(400);
    expect(frames.at(-1)?.flags.lowBattery).not.toBe(true);
    await run(4 * 60_000); // 0x6c - 4 = 0x68, below 0x6a
    expect(frames.at(-1)?.flags.lowBattery).toBe(true);
  });
});

describe('BoardSession over the fault scenarios (#8)', () => {
  async function scenario(name: 'low-battery' | 'disconnect-mid-test' | 'jump') {
    const scheduler = new VirtualScheduler();
    const { transport } = startScenario(name, { scheduler, seed: 3 });
    const session = new BoardSession({ transport, scheduler });
    const frames: Frame[] = [];
    const events: SessionEvent[] = [];
    session.onFrame((f) => frames.push(f));
    session.onEvent((e) => events.push(e));
    const run = async (ms: number) => {
      for (let t = 0; t < ms; t++) {
        scheduler.advance(1);
        await flush();
      }
    };
    const started = session.start();
    await run(400);
    await started;
    return { session, frames, events, run };
  }

  it('low-battery: every frame carries the flag, and the session warns', async () => {
    const { frames, events, run } = await scenario('low-battery');
    await run(2000);
    expect(frames.length).toBeGreaterThan(50);
    expect(frames.every((f) => f.flags.lowBattery === true)).toBe(true);
    expect(events.some((e) => e.type === 'battery')).toBe(true);
  });

  it('disconnect-mid-test: interrupted at 15 s, back after the dropout, gap flagged', async () => {
    const { session, frames, events, run } = await scenario('disconnect-mid-test');
    await run(22_000);
    expect(events.some((e) => e.type === 'interrupted')).toBe(true);
    expect(events.some((e) => e.type === 'reconnected')).toBe(true);
    expect(session.state).toBe('streaming');
    expect(frames.some((f) => f.flags.gapBefore === true)).toBe(true);
  });

  it('jump: the flight shows as frames with no COP (total below copMinKg)', async () => {
    const { frames, run } = await scenario('jump');
    await run(5000);
    expect(frames.some((f) => f.cop === null)).toBe(true);
    expect(frames.at(-1)?.cop).not.toBeNull();
  });
});

describe('BoardSession is transport-agnostic (invariant 1)', () => {
  it('a recorded simulator session replays into the same frames', async () => {
    const live = rig();
    live.board.setLoad([12, 18, 9, 21]);
    const rec = recordTransport(live.sim, {
      app: { name: 'BalanceLab', version: '0.0.0-test' },
      device: { name: DEFAULT_PROFILE.name },
      calibration: null,
      startedAt: '2026-12-24T00:00:00.000Z',
      nowUs: () => live.scheduler.now() * 1000,
    });
    const session = new BoardSession({ transport: rec.transport, scheduler: live.scheduler });
    const liveFrames: Frame[] = [];
    session.onFrame((f) => liveFrames.push(f));
    const started = session.start();
    await live.run(300);
    await started;
    const recording = rec.stop();

    const scheduler = new VirtualScheduler();
    const replay = new BoardSession({
      transport: new ReplayTransport(recording, { scheduler }),
      scheduler,
    });
    const replayed: Frame[] = [];
    replay.onFrame((f) => replayed.push(f));
    const replaying = replay.start();
    for (let t = 0; t < 300; t++) {
      scheduler.advance(1);
      await flush();
    }
    await replaying;
    expect(replay.calibration).toEqual(DEFAULT_PROFILE.calibration);
    expect(replayed.length).toBeGreaterThan(5);
    expect(replayed.map((f) => f.kg)).toEqual(
      liveFrames.slice(0, replayed.length).map((f) => f.kg),
    );
  });
});

describe('BoardSession playback of a recording (REC-01)', () => {
  /** Records a running session from its middle, as the recorder of the UI does. */
  async function recordFromTheMiddle() {
    const scheduler = new VirtualScheduler();
    const { transport } = startScenario('simple-weighing', { scheduler, seed: 5 });
    const recorder = new SessionRecorder(transport, { nowMs: () => scheduler.now() });
    const session = new BoardSession({ transport: recorder.transport, scheduler });
    const run = async (ms: number) => {
      for (let t = 0; t < ms; t++) {
        scheduler.advance(1);
        await flush();
      }
    };
    const started = session.start();
    await run(2500);
    await started;
    const frames: Frame[] = [];
    const calibration = session.calibration;
    if (calibration === null) throw new Error('no calibration');
    recorder.start({
      app: { name: 'BalanceLab', version: 'test' },
      deviceName: DEFAULT_PROFILE.name,
      calibration: null,
      startedAt: '2026-12-24T00:00:00.000Z',
    });
    session.onFrame((f) => frames.push(f));
    await run(1500);
    const recording = recorder.stop();
    await session.stop();
    return { recording, frames, calibration };
  }

  it('gives the same frames, without a handshake, with a pause and at another speed', async () => {
    const { recording, frames, calibration } = await recordFromTheMiddle();
    const scheduler = new VirtualScheduler();
    const transport = new ReplayTransport(recording, { scheduler });
    const session = new BoardSession({ transport, scheduler, playback: { calibration } });
    const states: SessionState[] = [];
    const events: SessionEvent[] = [];
    const replayed: Frame[] = [];
    session.onState((s) => states.push(s));
    session.onEvent((e) => events.push(e));
    session.onFrame((f) => replayed.push(f));
    await session.start();
    expect(session.state).toBe('streaming');
    scheduler.advance(400);
    await flush();
    transport.pause();
    scheduler.advance(60_000); // far over the silence limit: not a lost connection
    await flush();
    expect(session.state).toBe('streaming');
    transport.setSpeed(4);
    transport.resume();
    scheduler.advance(2000);
    await flush();
    const content = (f: Frame) => ({ ...f, seq: 0 });
    expect(frames.length).toBeGreaterThan(50);
    expect(replayed.map(content)).toEqual(frames.map(content));
    expect(states).toEqual(['connecting', 'streaming', 'stopped']); // the end is not a disconnect
    expect(events.filter((e) => e.type !== 'battery' && e.type !== 'button')).toEqual([]);
    expect(transport.sent).toEqual([]);
    expect(scheduler.pending).toBe(0);
  });
});

describe('BoardSession diagnostics and on-demand status (#131)', () => {
  /** Collects the data bytes of the 0x21 answers to the read at `addressLow` (PRT-27). */
  function readAnswers(transport: FaultyTransport, addressLow: number) {
    const bytes: number[] = [];
    transport.map = (b) => {
      if (b[0] === 0x21 && ((b[4] ?? 0) << 8) + (b[5] ?? 0) >= addressLow) {
        const at = ((b[4] ?? 0) << 8) + (b[5] ?? 0);
        if (at < addressLow + 0x20) bytes.push(...b.subarray(6, 6 + ((b[3] ?? 0) >> 4) + 1));
      }
      return b;
    };
    return bytes;
  }

  it('holds the init bytes as read, the board source and report 0x34 by default', async () => {
    const { session, transport, run, start } = rig();
    expect(session.diagnostics).toEqual({
      mode: 0x34,
      lastDataReportId: null,
      extensionId: null,
      calibrationBlock: null,
      referenceBlock: null,
      calibrationSource: null,
    });
    const calibrationBytes = readAnswers(transport, 0x0020);
    await start(400);
    await run(20);
    const d = session.diagnostics;
    expect(d.mode).toBe(0x34);
    expect(d.lastDataReportId).toBe(0x34);
    expect(d.calibrationSource).toBe('board');
    // PRT-04: six bytes ending 04 02.
    expect(d.extensionId).toHaveLength(6);
    expect([...(d.extensionId ?? new Uint8Array()).subarray(4)]).toEqual([0x04, 0x02]);
    // PRT-05: the 32 bytes exactly as the 0x21 answers carried them.
    expect([...(d.calibrationBlock ?? [])]).toEqual(calibrationBytes);
    expect(d.referenceBlock).toHaveLength(2);
    const parsed = parseCalibrationRead(
      d.calibrationBlock ?? new Uint8Array(),
      d.referenceBlock ?? new Uint8Array(),
    );
    expect(parsed.ok && parsed.value.calibration).toEqual(session.calibration);
  });

  it('mode 0x32: diagnostics name it, and the last data report is 0x32', async () => {
    const { session, run, start } = rig({ session: { mode: 0x32 } });
    await start(400);
    await run(20);
    expect(session.diagnostics.mode).toBe(0x32);
    expect(session.diagnostics.lastDataReportId).toBe(0x32);
  });

  it('returns copies: changing them does not change the session', async () => {
    const { session, start } = rig();
    await start(400);
    const a = session.diagnostics;
    a.extensionId?.fill(0);
    a.calibrationBlock?.fill(0);
    a.referenceBlock?.fill(0);
    const b = session.diagnostics;
    expect(b.extensionId?.[5]).toBe(0x02);
    expect(b.calibrationBlock?.some((v) => v !== 0)).toBe(true);
    expect(b.extensionId).not.toBe(a.extensionId);
  });

  it("calibration from the cache: the source is 'cache'", async () => {
    const cache = new MemoryCalibrationCache();
    cache.set(DEFAULT_PROFILE.address.toUpperCase(), DEFAULT_PROFILE.calibration);
    const { session, start } = rig({
      profile: { calibration: { kg0: [1, 1, 1, 1], kg17: [1, 1, 1, 1], kg34: [1, 1, 1, 1] } },
      session: { calibrationCache: cache },
    });
    await start(400);
    expect(session.diagnostics.calibrationSource).toBe('cache');
    // The bytes the board gave are still kept, as read.
    expect(session.diagnostics.calibrationBlock).toHaveLength(0x20);
  });

  it("playback: the source is 'playback', and requestStatus() rejects with 'stopped'", async () => {
    const scheduler = new VirtualScheduler();
    const transport = new SimTransport({ scheduler, seed: 1 });
    const session = new BoardSession({
      transport,
      scheduler,
      playback: { calibration: DEFAULT_PROFILE.calibration },
    });
    await session.start();
    expect(session.diagnostics.calibrationSource).toBe('playback');
    await expect(session.requestStatus()).rejects.toMatchObject({ code: 'stopped' });
    await session.stop();
  });

  it('requestStatus(): resolves with the board battery byte, emits battery, and streaming goes on', async () => {
    const { session, board, events, frames, run, start } = rig({
      profile: { statusBattery: 0x9a },
      session: { statusIntervalMs: 0 },
    });
    await start(400);
    board.setBattery({ statusBattery: 0x55, batteryLow: true });
    events.length = 0;
    const answer = session.requestStatus();
    await run(20);
    await expect(answer).resolves.toEqual({ battery: 0x55, batteryLow: true });
    expect(events).toContainEqual({ type: 'battery', statusBattery: 0x55, lowBattery: true });
    const before = frames.length;
    await run(200);
    expect(frames.length).toBeGreaterThan(before + 5);
    expect(frames.at(-1)?.flags.lowBattery).toBe(true);
  });

  it("requestStatus() outside streaming rejects with 'stopped'", async () => {
    const { session, start } = rig();
    await expect(session.requestStatus()).rejects.toBeInstanceOf(DeviceError);
    await expect(session.requestStatus()).rejects.toMatchObject({ code: 'stopped' });
    await start(400);
    await session.stop();
    await expect(session.requestStatus()).rejects.toMatchObject({ code: 'stopped' });
  });

  it("requestStatus() with no answer rejects with 'timeout' after commandTimeoutMs", async () => {
    const { session, transport, run, start } = rig({ session: { commandTimeoutMs: 300 } });
    await start(400);
    transport.map = (b) => (b[0] === 0x20 ? null : b);
    const answer = session.requestStatus();
    const settled = answer.then(
      () => 'resolved',
      (e: unknown) => (e instanceof DeviceError ? e.code : 'other'),
    );
    await run(299);
    let early = 'pending';
    void settled.then((v) => (early = v));
    await flush();
    expect(early).toBe('pending');
    await run(2);
    expect(await settled).toBe('timeout');
    expect(session.state).toBe('streaming');
  });
});
