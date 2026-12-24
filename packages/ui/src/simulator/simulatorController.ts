/**
 * Drives the simulator path for the control panel (spec §9, #23): which
 * scenario runs, with which seed, and the actions on the running board.
 * Every value it produces is simulated; the logic stays in
 * packages/simulator, this only picks and starts it.
 */
import type { Quad } from '@balancelab/protocol';
import {
  SCENARIOS,
  SimTransport,
  startScenario,
  type BodySimulator,
  type ScenarioName,
} from '@balancelab/simulator';
import { realScheduler, type Scheduler } from '@balancelab/transport';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ConnectionPath } from '../connection/paths.ts';

/** `demo` is a fixed synthetic load; the others are the scenarios of packages/simulator. */
export type SimulatorScenario = 'demo' | ScenarioName;

export const SIMULATOR_SCENARIOS: readonly SimulatorScenario[] = [
  'demo',
  ...(Object.keys(SCENARIOS) as ScenarioName[]),
];

export interface SimulatorState {
  scenario: SimulatorScenario;
  /** The seed of the board; the body uses seed + 1 (packages/simulator). */
  seed: number;
}

export interface SimulatorController {
  store: StoreApi<SimulatorState>;
  /** The `simulator` connection path: each transport runs the current scenario and seed. */
  path: ConnectionPath;
  /** Applies from the next connection. */
  setScenario: (scenario: SimulatorScenario) => void;
  /** A whole number from 0; anything else is ignored. Applies from the next connection. */
  setSeed: (seed: number) => void;
  /** PRT-11: the front button, down for a moment. */
  pressButton: () => void;
  /** Powers the virtual board off, as a radio dropout would (spec §11). */
  dropConnection: () => void;
}

export interface SimulatorControllerOptions {
  /** Default: the real clock. Tests pass a VirtualScheduler. */
  scheduler?: Scheduler;
  /** The load of the `demo` scenario, kg per sensor (TR, BR, TL, BL). */
  demoLoadKg: Quad<number>;
}

/** How long a press of the front button lasts. */
const PRESS_MS = 200;

export function createSimulatorController({
  scheduler = realScheduler,
  demoLoadKg,
}: SimulatorControllerOptions): SimulatorController {
  const store = createStore<SimulatorState>()(() => ({ scenario: 'demo', seed: 1 }));
  let running: { transport: SimTransport; body: BodySimulator | null } | null = null;

  function start(): SimTransport {
    running?.body?.stop();
    const { scenario, seed } = store.getState();
    if (scenario === 'demo') {
      const transport = new SimTransport({ scheduler, seed });
      transport.board.setLoad(demoLoadKg);
      running = { transport, body: null };
    } else {
      const { transport, body } = startScenario(scenario, { scheduler, seed });
      running = { transport, body };
    }
    return running.transport;
  }

  return {
    store,
    path: { id: 'simulator', availability: { available: true }, createTransport: start },
    setScenario: (scenario) => {
      store.setState({ scenario });
    },
    setSeed: (seed) => {
      if (Number.isSafeInteger(seed) && seed >= 0) store.setState({ seed });
    },
    pressButton: () => {
      const board = running?.transport.board;
      if (board === undefined) return;
      board.setButton(true);
      scheduler.setTimeout(() => {
        board.setButton(false);
      }, PRESS_MS);
    },
    dropConnection: () => {
      running?.transport.board.powerOff();
    },
  };
}
