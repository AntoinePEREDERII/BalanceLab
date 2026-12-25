/**
 * Drives the simulator path for the control panel (spec §9, #23): which
 * scenario runs, with which seed, and the actions on the running board.
 * Every value it produces is simulated; the logic stays in
 * packages/simulator, this only picks and starts it.
 */
import {
  BodySimulator,
  SCENARIOS,
  SimTransport,
  startScenario,
  SWAY_CONDITIONS,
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

/** What the sliders show: the running board and body, as last set (#105). */
export interface SimulatorLive {
  massKg: number;
  /** Held offset added to the body's mean COP, mm (+x right, +y front). */
  copOffsetMm: { x: number; y: number };
  /** Sway as a multiple of the eyes-open condition; 0 = still. */
  swayScale: number;
  /** Raw sensor noise, standard deviation in counts. */
  noiseRaw: number;
  /** PRT-20 (research): extension byte 10. */
  batteryRaw: number;
  onBoard: boolean;
}

export interface SimulatorState {
  scenario: SimulatorScenario;
  /** The seed of the board; the body uses seed + 1 (packages/simulator). */
  seed: number;
  /** Null until the simulator runs. */
  live: SimulatorLive | null;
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
  /** Live controls of the running board and body (#105); no effect before it runs. */
  setMass: (kg: number) => void;
  setCopOffset: (offsetMm: { x: number; y: number }) => void;
  setSwayScale: (scale: number) => void;
  setNoise: (raw: number) => void;
  setBatteryRaw: (raw: number) => void;
  stepOn: () => void;
  stepOff: () => void;
  /**
   * Reads back what the body's own schedule changed (a scenario stepping on
   * or off, or changing the mass), so the controls show the running state.
   */
  sync: () => void;
}

export interface SimulatorControllerOptions {
  /** Default: the real clock. Tests pass a VirtualScheduler. */
  scheduler?: Scheduler;
  /** The `demo` body: a still person of this mass, held at this COP. */
  demo?: { massKg: number; copMm: { x: number; y: number } };
}

/** Synthetic demo: 74 kg, still, a little to the left and to the front. Not a person. */
export const SIMULATOR_DEMO_BODY = { massKg: 74, copMm: { x: -12, y: 3 } } as const;

const EYES_OPEN = SWAY_CONDITIONS['eyes-open'];

/** How long a press of the front button lasts. */
const PRESS_MS = 200;

export function createSimulatorController({
  scheduler = realScheduler,
  demo = SIMULATOR_DEMO_BODY,
}: SimulatorControllerOptions = {}): SimulatorController {
  const store = createStore<SimulatorState>()(() => ({ scenario: 'demo', seed: 1, live: null }));
  let running: { transport: SimTransport; body: BodySimulator } | null = null;
  /** The pending release of a front-button press, if any. */
  let release: unknown = null;

  function cancelRelease() {
    if (release === null) return;
    scheduler.clearTimeout(release);
    release = null;
  }

  function start(): SimTransport {
    cancelRelease();
    running?.body.stop();
    const { scenario, seed } = store.getState();
    let swayScale = 1;
    if (scenario === 'demo') {
      const transport = new SimTransport({ scheduler, seed });
      const body = new BodySimulator({
        scheduler,
        setLoad: (kg) => {
          transport.board.setLoad(kg);
        },
        body: { massKg: demo.massKg },
        seed: seed + 1,
      });
      swayScale = 0;
      body.setSway(scaledSway(0));
      body.setCopOffset(demo.copMm);
      body.start();
      running = { transport, body };
    } else {
      const { transport, body } = startScenario(scenario, { scheduler, seed });
      running = { transport, body };
    }
    const { body, transport } = running;
    store.setState({
      live: {
        massKg: body.state.massKg,
        copOffsetMm: body.state.copOffsetMm,
        swayScale,
        noiseRaw: transport.board.noiseRaw,
        batteryRaw: transport.board.battery.batteryRaw,
        onBoard: body.state.onBoard,
      },
    });
    return transport;
  }

  /** Applies `act` to the running simulator, then records the new live values. */
  function live(patch: Partial<SimulatorLive>, act: (r: NonNullable<typeof running>) => void) {
    const current = store.getState().live;
    if (running === null || current === null) return;
    act(running);
    store.setState({ live: { ...current, ...patch } });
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
      cancelRelease();
      board.setButton(true);
      release = scheduler.setTimeout(() => {
        release = null;
        board.setButton(false);
      }, PRESS_MS);
    },
    dropConnection: () => {
      cancelRelease();
      running?.transport.board.powerOff();
    },
    setMass: (massKg) => {
      live({ massKg }, (r) => {
        r.body.update({ massKg });
      });
    },
    setCopOffset: (copOffsetMm) => {
      live({ copOffsetMm }, (r) => {
        r.body.setCopOffset(copOffsetMm);
      });
    },
    setSwayScale: (swayScale) => {
      live({ swayScale }, (r) => {
        r.body.setSway(scaledSway(swayScale));
      });
    },
    setNoise: (noiseRaw) => {
      live({ noiseRaw }, (r) => {
        r.transport.board.setNoise(noiseRaw);
      });
    },
    setBatteryRaw: (batteryRaw) => {
      live({ batteryRaw }, (r) => {
        r.transport.board.setBattery({ batteryRaw });
      });
    },
    stepOn: () => {
      live({ onBoard: true }, (r) => {
        r.body.stepOn();
      });
    },
    stepOff: () => {
      live({ onBoard: false }, (r) => {
        r.body.stepOff();
      });
    },
    sync: () => {
      const current = store.getState().live;
      if (running === null || current === null) return;
      const { massKg, onBoard } = running.body.state;
      if (massKg === current.massKg && onBoard === current.onBoard) return;
      store.setState({ live: { ...current, massKg, onBoard } });
    },
  };
}

/** The eyes-open sway of packages/simulator, scaled; 0 keeps the body still. */
function scaledSway(scale: number) {
  return {
    ...EYES_OPEN,
    stdMm: { x: EYES_OPEN.stdMm.x * scale, y: EYES_OPEN.stdMm.y * scale },
  };
}
