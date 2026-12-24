import { readFileSync } from 'node:fs';
import {
  computeCop,
  convert,
  decodeBoardData,
  decodeInput,
  encodeOutput,
  extensionInitReports,
} from '@balancelab/protocol';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { SCENARIOS, startScenario, type ScenarioName } from './scenarios.ts';

const NAMES = Object.keys(SCENARIOS) as ScenarioName[];

/** Runs a scenario through its transport, as a driver would, and decodes the frames. */
async function record(name: ScenarioName, seed: number, ms: number) {
  const scheduler = new VirtualScheduler();
  const { transport } = startScenario(name, { scheduler, seed });
  const raw: { tUs: number; bytes: Uint8Array }[] = [];
  transport.onReport((r) => raw.push(r));
  const opened = transport.open();
  scheduler.advance(1);
  await opened;
  for (const r of [
    ...extensionInitReports().slice(0, 2),
    { type: 'reporting-mode', mode: 0x34, continuous: true, ackRequest: false, rumble: false },
  ] as const) {
    const bytes = encodeOutput(r);
    if (!bytes.ok) throw bytes.error;
    await transport.send(bytes.value);
    scheduler.advance(10);
  }
  raw.length = 0;
  scheduler.advance(ms);
  const calibration = transport.board.profile.calibration;
  const frames = raw.flatMap((r) => {
    const d = decodeInput(r.bytes);
    if (!d.ok || d.value.type !== 'data') return [];
    const b = decodeBoardData(d.value.extension);
    if (!b.ok) return [];
    const w = convert(b.value.raw, calibration);
    return [{ tMs: r.tUs / 1000, totalKg: w.totalKg, cop: computeCop(w.kg).cop }];
  });
  return { frames, raw };
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const std = (v: number[]) => {
  const m = mean(v);
  return Math.sqrt(mean(v.map((x) => (x - m) ** 2)));
};

describe('scenarios (spec §9)', () => {
  it.each(NAMES)('%s is reproducible by seed', async (name) => {
    const a = await record(name, 7, 3000);
    const b = await record(name, 7, 3000);
    const c = await record(name, 8, 3000);
    const hex = (r: typeof a) =>
      r.raw.map((x) => `${String(x.tUs)}:${Array.from(x.bytes).join(',')}`);
    expect(a.raw.length).toBeGreaterThan(50);
    expect(hex(a)).toEqual(hex(b));
    expect(hex(a)).not.toEqual(hex(c));
  });

  it.each([
    ['simple-weighing', 70],
    ['child-25kg', 25],
    ['heavy-140kg', 140],
    ['post-op-70-30', 75],
  ] as const)('%s: the mean load matches the configured mass within 0.3 kg', async (name, kg) => {
    const { frames } = await record(name, 1, 15_000);
    const steady = frames.filter((f) => f.tMs > 4000);
    // Noise of 3 counts per sensor is about 0.03 kg; the mean over 10 s is far tighter than 0.3 kg.
    expect(Math.abs(mean(steady.map((f) => f.totalKg)) - kg)).toBeLessThan(0.3);
  });

  it('post-op-70-30: the COP sits to the right (+40 mm)', async () => {
    const { frames } = await record('post-op-70-30', 1, 20_000);
    const x = frames.flatMap((f) => (f.cop === null ? [] : [f.cop.xMm]));
    expect(Math.abs(mean(x) - 40)).toBeLessThan(3);
  });

  it('romberg: the sway grows when the eyes close', async () => {
    const { frames } = await record('romberg', 2, 62_000);
    const y = (from: number, to: number) =>
      frames.flatMap((f) => (f.cop !== null && f.tMs > from && f.tMs < to ? [f.cop.yMm] : []));
    expect(std(y(34_000, 62_000))).toBeGreaterThan(1.2 * std(y(2000, 30_000)));
  });

  it('every scenario is documented with its parameters (docs/simulator/scenarios.md)', () => {
    const doc = readFileSync(
      new URL('../../../docs/simulator/scenarios.md', import.meta.url),
      'utf8',
    );
    for (const name of NAMES) {
      expect(doc).toContain(`\`${name}\``);
      expect(doc).toContain(SCENARIOS[name].title);
    }
  });
});
