// @vitest-environment node
import { BoardSession } from '@balancelab/device';
import { SimTransport } from '@balancelab/simulator';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { createSimulatorController, SIMULATOR_SCENARIOS } from './simulatorController.ts';

const LOAD = [18, 17, 20, 19] as const;

const run = async (scheduler: VirtualScheduler, ms: number) => {
  for (let t = 0; t < ms; t++) {
    scheduler.advance(1);
    for (let i = 0; i < 20; i++) await Promise.resolve();
  }
};

function rig() {
  const scheduler = new VirtualScheduler();
  const sim = createSimulatorController({ scheduler, demoLoadKg: [...LOAD] });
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

  it('starts on the demo load with seed 1', async () => {
    const { sim, open } = rig();
    expect(sim.store.getState()).toMatchObject({ scenario: 'demo', seed: 1 });
    const t = await open();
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
    }).not.toThrow();
  });
});
