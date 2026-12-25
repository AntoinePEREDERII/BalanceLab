/**
 * Ready-made scenarios (spec §9, level 2, #8). Each one is a board profile
 * plus a body, reproducible by seed. Everything they produce is simulated
 * data. Their parameters are listed in docs/simulator/scenarios.md, and a
 * test keeps that page in step with this file.
 */
import type { Scheduler } from '@balancelab/transport';
import { BodySimulator, type BodyConfig } from './body.ts';
import type { BoardProfile } from './profile.ts';
import { SimTransport } from './sim-transport.ts';
import { PRT15_LITERATURE_TIMING } from './timing.ts';

export interface ScenarioDefinition {
  title: string;
  /** Suggested recording length, ms. */
  durationMs: number;
  profile: Partial<BoardProfile>;
  body: BodyConfig;
}

/** Level 2 board defaults shared by every scenario: PRT-15 timing and PRT-16-sized noise. */
const LEVEL2: Partial<BoardProfile> = {
  timing: PRT15_LITERATURE_TIMING,
  // 3 counts ≈ 0.03 kg per sensor: well inside PRT-16 (±9.1 N in total).
  noiseRaw: 3,
};

export const SCENARIOS = {
  'simple-weighing': {
    title: 'Simple weighing: 70 kg, eyes open',
    durationMs: 20_000,
    profile: LEVEL2,
    body: { massKg: 70, events: [{ type: 'step-on', startMs: 1000, durationMs: 800 }] },
  },
  'child-25kg': {
    title: 'A 25 kg child, narrow stance',
    durationMs: 20_000,
    profile: LEVEL2,
    body: {
      massKg: 25,
      footSpacingMm: 140,
      events: [{ type: 'step-on', startMs: 1000, durationMs: 500 }],
    },
  },
  'heavy-140kg': {
    title: 'A 140 kg person, near the rated load (PRT-18)',
    durationMs: 20_000,
    profile: LEVEL2,
    body: {
      massKg: 140,
      footSpacingMm: 240,
      events: [{ type: 'step-on', startMs: 1000, durationMs: 1200 }],
    },
  },
  romberg: {
    title: 'Romberg: 30 s eyes open, then 30 s eyes closed',
    durationMs: 62_000,
    profile: LEVEL2,
    body: {
      massKg: 70,
      footSpacingMm: 100,
      events: [{ type: 'condition', startMs: 32_000, condition: 'eyes-closed' }],
    },
  },
  'post-op-70-30': {
    title: 'Weight bearing 70 % right, 30 % left',
    durationMs: 30_000,
    profile: LEVEL2,
    body: { massKg: 75, rightShare: 0.7 },
  },
  'low-battery': {
    title: 'Low battery: byte 10 below the empty bar, status flag on (PRT-20, PRT-26)',
    durationMs: 30_000,
    profile: {
      ...LEVEL2,
      batteryRaw: 0x69,
      statusBattery: 0x30,
      batteryDrainRawPerMin: 0.5,
      lowBatteryRaw: 0x6a,
    },
    body: { massKg: 70 },
  },
  'disconnect-mid-test': {
    title: 'Radio dropout of 3 s in the middle of a 30 s test',
    durationMs: 30_000,
    profile: { ...LEVEL2, dropouts: [{ startMs: 15_000, durationMs: 3000 }] },
    body: { massKg: 70 },
  },
  'sit-to-stand': {
    title: 'Sit-to-stand: seated with the feet on the board, then standing',
    durationMs: 10_000,
    profile: LEVEL2,
    body: { massKg: 70, events: [{ type: 'sit-to-stand', startMs: 2000, durationMs: 2000 }] },
  },
  jump: {
    title: 'Countermovement jump with 400 ms of flight',
    durationMs: 8000,
    profile: LEVEL2,
    body: { massKg: 70, events: [{ type: 'jump', startMs: 3000, flightMs: 400 }] },
  },
} as const satisfies Record<string, ScenarioDefinition>;

export type ScenarioName = keyof typeof SCENARIOS;

export interface RunningScenario {
  name: ScenarioName;
  definition: ScenarioDefinition;
  /** The `sim` transport to give to a BoardSession (or the UI). */
  transport: SimTransport;
  body: BodySimulator;
}

/**
 * Builds a scenario on `scheduler`: a SimTransport with the scenario's
 * profile, and the body model already running on its board. The board
 * seed is `seed` and the body seed `seed + 1`.
 */
export function startScenario(
  name: ScenarioName,
  options: { scheduler: Scheduler; seed?: number },
): RunningScenario {
  const seed = options.seed ?? 1;
  const definition: ScenarioDefinition = SCENARIOS[name];
  const transport = new SimTransport({
    scheduler: options.scheduler,
    profile: definition.profile,
    seed,
  });
  const body = new BodySimulator({
    scheduler: options.scheduler,
    setLoad: (kg) => {
      transport.board.setLoad(kg);
    },
    body: definition.body,
    seed: seed + 1,
  });
  body.start();
  return { name, definition, transport, body };
}
