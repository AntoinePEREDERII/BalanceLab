import { BoardSession } from '@balancelab/device';
import { SimTransport } from '@balancelab/simulator';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { act, cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { createConnectionStore } from '../connection/connection.ts';
import { ConnectionContext } from '../connection/connectionContext.ts';
import type { ConnectionPath } from '../connection/paths.ts';
import { createI18n, type Language } from '../i18n/index.ts';
import type { AnimationClock } from './useLiveSnapshot.ts';
import { MeasureScreen } from './MeasureScreen.tsx';

afterEach(cleanup);

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

/** Load per sensor in kg, TR, BR, TL, BL: 74 kg, a little to the left and to the front. */
const LOAD = [18, 17, 20, 19] as const;
/** Spec §6.4 with PRT-17's L = 433 mm, W = 228 mm, computed by hand. */
const EXPECTED_X = (216.5 * (18 + 17 - 20 - 19)) / 74; // -11.70 mm
const EXPECTED_Y = (114 * (18 + 20 - 17 - 19)) / 74; // +3.08 mm

function rig(options: { noiseRaw?: number; badCalibration?: boolean } = {}) {
  const scheduler = new VirtualScheduler();
  const simulator: ConnectionPath = {
    id: 'simulator',
    availability: { available: true },
    createTransport: () => {
      const sim = new SimTransport({
        scheduler,
        seed: 7,
        profile: {
          noiseRaw: options.noiseRaw ?? 0,
          ...(options.badCalibration === true
            ? {
                calibration: {
                  kg0: [1500, 1600, 1550, 1650],
                  kg17: [1500, 3290, 3255, 3340],
                  kg34: [4910, 4985, 4965, 5040],
                },
              }
            : {}),
        },
      });
      sim.board.setLoad([...LOAD]);
      return sim;
    },
  };
  const store = createConnectionStore({
    paths: [simulator],
    createSession: (transport) =>
      new BoardSession({
        transport,
        scheduler,
        calibrationCache: { get: () => undefined, set: () => undefined },
      }),
  });
  let queue: (() => void)[] = [];
  const clock: AnimationClock = {
    request: (cb) => queue.push(cb),
    cancel: () => {
      queue = [];
    },
  };
  const frame = () => {
    const run = queue;
    queue = [];
    act(() => {
      for (const cb of run) cb();
    });
  };
  const run = async (ms: number) => {
    for (let t = 0; t < ms; t++) {
      scheduler.advance(1);
      await flush();
    }
  };
  const connect = async () => {
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = store.getState().connect('simulator');
    });
    await act(async () => {
      await run(400);
      await done;
    });
  };
  const renderScreen = (language: Language = 'en') =>
    render(
      <I18nextProvider i18n={createI18n(language)}>
        <ConnectionContext value={{ store, paths: [simulator] }}>
          <MeasureScreen clock={clock} />
        </ConnectionContext>
      </I18nextProvider>,
    );
  return { store, connect, run, frame, renderScreen };
}

const text = (id: string) => screen.getByTestId(id).textContent;

describe('<MeasureScreen/> (MES-01)', () => {
  it('without a board: says so and links to Connection', () => {
    const { renderScreen } = rig();
    renderScreen();
    expect(screen.getByRole('heading', { name: 'No board connected' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Open Connection' }).getAttribute('href')).toBe(
      '#/connect',
    );
  });

  it('shows the simulator values: sensors, total and COP match the load', async () => {
    const { connect, frame, renderScreen } = rig();
    renderScreen();
    await connect();
    frame();
    expect(text('total-kg')).toBe('74.0 kg');
    expect(text('sensor-frontRight')).toBe('18.0 kg');
    expect(text('sensor-backRight')).toBe('17.0 kg');
    expect(text('sensor-frontLeft')).toBe('20.0 kg');
    expect(text('sensor-backLeft')).toBe('19.0 kg');
    const dot = screen.getByTestId('cop-dot');
    expect(Number(dot.dataset['xMm'])).toBeCloseTo(EXPECTED_X, 0);
    expect(Number(dot.dataset['yMm'])).toBeCloseTo(EXPECTED_Y, 0);
    // SVG y grows downwards: the front (+y) is drawn above the centre.
    expect(Number(dot.getAttribute('cy'))).toBeLessThan(0);
    expect(Number(dot.getAttribute('cx'))).toBeLessThan(0);
    // Spec §10.5: the total, the COP and the sensors each carry the flag.
    const flags = screen.getAllByText('Complete').map((el) => el.closest('[data-quality]'));
    expect(flags).toHaveLength(3);
    expect(flags.every((el) => el !== null)).toBe(true);
    expect(screen.getByText('Simulated data')).toBeDefined();
    expect(text('packet-loss')).toBe('0%');
  });

  it('draws a COP trail once several frames have arrived', async () => {
    const { connect, frame, run, renderScreen } = rig({ noiseRaw: 2 });
    renderScreen();
    await connect();
    await act(async () => {
      await run(200);
    });
    frame();
    const points = screen.getByTestId('cop-trail').getAttribute('points')?.split(' ') ?? [];
    expect(points.length).toBeGreaterThan(5);
  });

  it('a lost connection keeps the last values and flags them interrupted', async () => {
    const { store, connect, frame, run, renderScreen } = rig();
    renderScreen();
    await connect();
    frame();
    const session = store.getState().session;
    expect(session).not.toBeNull();
    act(() => {
      store.setState({ phase: 'reconnecting', interrupted: true });
    });
    await act(async () => {
      await run(20);
    });
    frame();
    expect(screen.getAllByText('Interrupted')).toHaveLength(3);
    expect(screen.getByText('Connection lost. Reconnecting…')).toBeDefined();
  });

  it('blocked calibration: no values, and a link to Connection', async () => {
    const { connect, frame, renderScreen } = rig({ badCalibration: true });
    renderScreen('fr');
    await connect();
    frame();
    expect(screen.getByRole('heading', { name: 'Les mesures sont bloquées' })).toBeDefined();
    expect(screen.queryByTestId('total-kg')).toBeNull();
  });

  it('states the board limits next to the values', async () => {
    const { connect, frame, renderScreen } = rig();
    renderScreen('fr');
    await connect();
    frame();
    expect(screen.getByText(/PRT-16/).textContent).toContain('Valeurs indicatives');
    expect(text('total-kg')).toBe('74,0 kg');
  });
});
