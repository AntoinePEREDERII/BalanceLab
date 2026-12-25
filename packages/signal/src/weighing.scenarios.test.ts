/** MES-02 over the simulator scenarios of spec §9. Everything here is simulated data. */
import { BoardSession, type Frame } from '@balancelab/device';
import { startScenario, type ScenarioName } from '@balancelab/simulator';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { WeighingMonitor, type WeighingState } from './index.ts';

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

/** Runs a scenario through the real driver; `atMs` is the virtual time of each frame. */
async function weigh(name: ScenarioName, seed: number, untilMs: number) {
  const scheduler = new VirtualScheduler();
  const { transport } = startScenario(name, { scheduler, seed });
  const session = new BoardSession({ transport, scheduler });
  const monitor = new WeighingMonitor();
  const states: { atMs: number; frame: Frame; state: WeighingState }[] = [];
  session.onFrame((frame) => {
    states.push({ atMs: scheduler.now(), frame, state: monitor.push(frame) });
  });
  const started = session.start();
  while (scheduler.now() < untilMs) {
    scheduler.advance(2);
    await flush();
  }
  await started;
  await session.stop();
  return states;
}

const SEEDS = [1, 2, 3];

describe.each([
  // The step-on ends at startMs + durationMs of the scenario (docs/simulator/scenarios.md).
  { name: 'simple-weighing', massKg: 70, stillFromMs: 1800 },
  { name: 'child-25kg', massKg: 25, stillFromMs: 1500 },
  { name: 'heavy-140kg', massKg: 140, stillFromMs: 2200 },
] as const)('$name', ({ name, massKg, stillFromMs }) => {
  it.each(SEEDS)('locks on the mass within 1.5 s of standing still (seed %i)', async (seed) => {
    const states = await weigh(name, seed, 8000);
    const first = states.find((s) => s.state.phase === 'locked');
    expect(first).toBeDefined();
    if (first === undefined) return;
    // A full 1 s window, plus at most 0.5 s for the end of the movement to leave it.
    expect(first.atMs).toBeGreaterThan(stillFromMs);
    expect(first.atMs).toBeLessThan(stillFromMs + 1500);
    // Same tolerance as the scenario's own mean-load test; well inside PRT-16 (±0.9 kg).
    expect(Math.abs((first.state.locked?.kg ?? 0) - massKg)).toBeLessThan(0.3);
    expect(first.state.locked?.quality).toBe('complete');
    // Standing still, it stays locked.
    expect(states.filter((s) => s.atMs > first.atMs).every((s) => s.state.locked !== null)).toBe(
      true,
    );
  });
});

describe('faults and movements', () => {
  it('sit-to-stand: unlocks when the person rises, then locks on the full weight', async () => {
    const states = await weigh('sit-to-stand', 1, 8000);
    const rising = states.filter((s) => s.atMs > 2500 && s.atMs < 3500);
    expect(rising.length).toBeGreaterThan(0);
    expect(rising.every((s) => s.state.phase === 'measuring')).toBe(true);
    expect(Math.abs((states.at(-1)?.state.locked?.kg ?? 0) - 70)).toBeLessThan(0.3);
  });

  it('jump: no lock in flight', async () => {
    const states = await weigh('jump', 1, 6000);
    const flight = states.filter((s) => s.frame.totalKg <= 5);
    expect(flight.length).toBeGreaterThan(0);
    expect(flight.every((s) => s.state.phase === 'empty' && s.state.locked === null)).toBe(true);
  });

  it('low battery: the locked weight carries the flag', async () => {
    const states = await weigh('low-battery', 1, 4000);
    expect(states.at(-1)?.state.locked?.quality).toBe('low-battery');
  });
});
