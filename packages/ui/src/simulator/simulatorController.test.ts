// @vitest-environment node
import { BoardSession } from '@balancelab/device';
import { SimTransport } from '@balancelab/simulator';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it, vi } from 'vitest';
import { createSimulatorController, SIMULATOR_SCENARIOS } from './simulatorController.ts';

const run = async (scheduler: VirtualScheduler, ms: number) => {
  for (let t = 0; t < ms; t++) {
    scheduler.advance(1);
    for (let i = 0; i < 20; i++) await Promise.resolve();
  }
};

function rig() {
  const scheduler = new VirtualScheduler();
  const sim = createSimulatorController({ scheduler });
  const open = async () => {
    const t = await sim.path.createTransport();
    if (!(t instanceof SimTransport)) throw new Error('expected the simulator');
    await t.open();
    return t;
  };
  return { scheduler, sim, open };
}

describe('simulator controller (spec §9, #23)', () => {
  it('offers the demo load first, then every simulator scenario', () => {
    expect(SIMULATOR_SCENARIOS[0]).toBe('demo');
    expect(SIMULATOR_SCENARIOS).toContain('romberg');
    expect(SIMULATOR_SCENARIOS).toHaveLength(10);
  });

  it('starts on the demo body with seed 1', async () => {
    const { sim, open, scheduler } = rig();
    expect(sim.store.getState()).toMatchObject({ scenario: 'demo', seed: 1 });
    const t = await open();
    scheduler.advance(10);
    const { calibration } = t.board.profile;
    t.board.rawValues().forEach((raw, i) => {
      expect(raw).toBeGreaterThan(calibration.kg0[i] ?? Infinity);
    });
  });

  it('runs the chosen scenario with the chosen seed, reproducibly', async () => {
    const a = rig();
    a.sim.setScenario('romberg');
    a.sim.setSeed(42);
    const ta = await a.open();
    a.scheduler.advance(3000);
    const b = rig();
    b.sim.setScenario('romberg');
    b.sim.setSeed(42);
    const tb = await b.open();
    b.scheduler.advance(3000);
    expect(ta.board.rawValues()).toEqual(tb.board.rawValues());
    expect(a.sim.store.getState()).toMatchObject({ scenario: 'romberg', seed: 42 });
  });

  it('a new transport stops the body of the previous one', async () => {
    const { sim, scheduler, open } = rig();
    sim.setScenario('simple-weighing');
    const first = await open();
    scheduler.advance(10);
    const pendingWithOne = scheduler.pending;
    await open();
    scheduler.advance(10);
    expect(scheduler.pending).toBeLessThanOrEqual(pendingWithOne + 2);
    const before = first.board.rawValues();
    scheduler.advance(500);
    expect(first.board.rawValues()).toEqual(before); // its body no longer moves
  });

  it('rejects a seed that is not a whole number from 0', () => {
    const { sim } = rig();
    sim.setSeed(7);
    sim.setSeed(-1);
    sim.setSeed(2.5);
    sim.setSeed(Number.NaN);
    expect(sim.store.getState().seed).toBe(7);
  });

  it('presses the front button for a moment (PRT-11)', async () => {
    const { sim, scheduler } = rig();
    const t = await sim.path.createTransport();
    const session = new BoardSession({
      transport: t,
      scheduler,
      calibrationCache: { get: () => undefined, set: () => undefined },
    });
    const buttons: boolean[] = [];
    session.onFrame((f) => buttons.push(f.button));
    const started = session.start();
    await run(scheduler, 300);
    await started;
    sim.pressButton();
    await run(scheduler, 100);
    expect(buttons).toContain(true);
    await run(scheduler, 400);
    expect(buttons.at(-1)).toBe(false);
    await session.stop();
  });

  it('drops the connection: the board powers off', async () => {
    const { sim, open } = rig();
    const t = await open();
    expect(t.board.powered).toBe(true);
    sim.dropConnection();
    expect(t.board.powered).toBe(false);
  });

  it('controls do nothing before the simulator runs', () => {
    const { sim } = rig();
    expect(() => {
      sim.pressButton();
      sim.dropConnection();
      sim.setMass(50);
      sim.stepOff();
    }).not.toThrow();
    expect(sim.store.getState().live).toBeNull();
  });

  it('the demo is a still 74 kg body: live values start from it', async () => {
    const { sim, open } = rig();
    await open();
    expect(sim.store.getState().live).toMatchObject({
      massKg: 74,
      copOffsetMm: { x: -12, y: 3 },
      swayScale: 0,
      onBoard: true,
    });
  });

  it('live controls reach the running board and body (#105)', async () => {
    const { sim, scheduler, open } = rig();
    const t = await open();
    scheduler.advance(10);
    const sum = () => t.board.rawValues().reduce((a, b) => a + b, 0);
    const heavy = sum();
    sim.setMass(30);
    scheduler.advance(10);
    expect(sum()).toBeLessThan(heavy);
    sim.setNoise(5);
    expect(t.board.noiseRaw).toBe(5);
    sim.setBatteryRaw(0x69);
    expect(t.board.battery.batteryRaw).toBe(0x69);
    sim.setCopOffset({ x: 100, y: 0 });
    scheduler.advance(10);
    const [tr, br, tl, bl] = t.board.rawValues();
    expect(tr + br).toBeGreaterThan(tl + bl); // more load on the right sensors
    sim.setSwayScale(2);
    sim.stepOff();
    scheduler.advance(1000);
    const empty = sum();
    sim.stepOn();
    scheduler.advance(1000);
    expect(sum()).toBeGreaterThan(empty);
    expect(sim.store.getState().live).toMatchObject({
      massKg: 30,
      copOffsetMm: { x: 100, y: 0 },
      swayScale: 2,
      noiseRaw: 5,
      batteryRaw: 0x69,
      onBoard: true,
    });
  });
  it('sync() reads back what a scenario did to the body (step-on at 1 s)', async () => {
    const { sim, open, scheduler } = rig();
    sim.setScenario('simple-weighing');
    await open();
    sim.sync();
    expect(sim.store.getState().live).toMatchObject({ onBoard: false, massKg: 70 });
    scheduler.advance(2500);
    sim.sync();
    expect(sim.store.getState().live).toMatchObject({ onBoard: true, massKg: 70 });
  });

  it('sync() keeps the same state object when nothing changed', async () => {
    const { sim, open } = rig();
    await open();
    const before = sim.store.getState();
    sim.sync();
    expect(sim.store.getState()).toBe(before);
  });

  it('a new transport or a drop clears a pending button release', async () => {
    const { sim, open, scheduler } = rig();
    await open();
    const set = vi.spyOn(scheduler, 'setTimeout');
    const cleared = vi.spyOn(scheduler, 'clearTimeout');
    const press = () => {
      set.mockClear();
      sim.pressButton();
      return set.mock.results.at(-1)?.value as unknown;
    };
    const first = press();
    sim.dropConnection();
    expect(cleared).toHaveBeenCalledWith(first);
    const second = press();
    await open();
    expect(cleared).toHaveBeenCalledWith(second);
  });
});
