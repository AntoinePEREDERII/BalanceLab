import { BoardSession, type Quad } from '@balancelab/device';
import { SimTransport, type VirtualBoard } from '@balancelab/simulator';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { SettingsContext } from '../app/settingsContext.ts';
import { createConnectionStore } from '../connection/connection.ts';
import { ConnectionContext } from '../connection/connectionContext.ts';
import type { ConnectionPath } from '../connection/paths.ts';
import { createI18n, type Language } from '../i18n/index.ts';
import { createRecordingStore, type SaveFile } from '../recording/recording.ts';
import { RecordingContext } from '../recording/recordingContext.ts';
import { createSettingsStore } from '../settings.ts';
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

function rig(
  options: {
    noiseRaw?: number;
    badCalibration?: boolean;
    load?: Quad<number>;
    saveFile?: SaveFile;
  } = {},
) {
  localStorage.clear();
  const settings = createSettingsStore(localStorage, 'en');
  let board: VirtualBoard | null = null;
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
      sim.board.setLoad(options.load ?? [...LOAD]);
      board = sim.board;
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
  const recording = createRecordingStore({
    connection: store,
    appVersion: 'test',
    saveFile: options.saveFile ?? (() => Promise.resolve('saved')),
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
        <SettingsContext value={settings}>
          <ConnectionContext value={{ store, paths: [simulator] }}>
            <RecordingContext value={recording}>
              <MeasureScreen clock={clock} />
            </RecordingContext>
          </ConnectionContext>
        </SettingsContext>
      </I18nextProvider>,
    );
  /** Changes the load, waits `ms` and renders the next animation frame. */
  const load = async (kg: Quad<number>, ms: number) => {
    board?.setLoad(kg);
    await act(async () => {
      await run(ms);
    });
    frame();
  };
  return { store, settings, connect, run, frame, load, renderScreen };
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

describe('<MeasureScreen/> weighing (MES-02)', () => {
  const EMPTY: Quad<number> = [0, 0, 0, 0];
  const PAD: Quad<number> = [0.3, 0.3, 0.3, 0.3];
  const PERSON: Quad<number> = [18, 17, 20, 19];

  it('locks the weight, says so once, and shows its quality flag', async () => {
    const { connect, load, renderScreen } = rig({ load: EMPTY });
    renderScreen();
    await connect();
    await load(PERSON, 500);
    expect(text('weighing-phase')).toBe('Measuring…');
    expect(text('weight-announcement')).toBe('');
    await load(PERSON, 1000);
    expect(text('weighing-phase')).toBe('Stable');
    expect(text('total-kg')).toBe('74.0 kg');
    expect(text('weight-announcement')).toBe('Stable weight: 74.0 kg. Quality: Complete.');
    const card = screen.getByRole('region', { name: 'Total weight' });
    expect(card.querySelector('[data-quality="complete"]')).not.toBeNull();
  });

  it('unlocks when the person steps off, and never locks an empty board', async () => {
    const { connect, load, renderScreen } = rig();
    renderScreen();
    await connect();
    await load(PERSON, 1500);
    expect(text('weighing-phase')).toBe('Stable');
    await load(EMPTY, 50);
    expect(text('weighing-phase')).toBe('Board empty');
    await load(EMPTY, 3000);
    expect(text('weighing-phase')).toBe('Board empty');
    expect(text('total-kg')).toBe('0.0 kg');
  });

  it('tares an empty board: total and sensors are net, and the tare is shown', async () => {
    const { connect, load, renderScreen } = rig({ load: PAD });
    renderScreen();
    await connect();
    await load(PAD, 1500);
    expect(text('total-kg')).toBe('1.2 kg');
    fireEvent.click(screen.getByRole('button', { name: 'Tare' }));
    expect(screen.getByText('Tare set: 1.2 kg.')).toBeDefined();
    await load(PAD, 50);
    expect(text('total-kg')).toBe('0.0 kg');
    await load([18.3, 17.3, 20.3, 19.3], 1500);
    expect(text('total-kg')).toBe('74.0 kg');
    expect(text('sensor-frontRight')).toBe('18.0 kg');
    fireEvent.click(screen.getByRole('button', { name: 'Clear tare' }));
    await load(PAD, 50);
    expect(text('total-kg')).toBe('1.2 kg');
  });

  it('refuses a tare with someone on the board, and says what to do', async () => {
    const { connect, load, renderScreen } = rig();
    renderScreen('fr');
    await connect();
    await load(PERSON, 1500);
    fireEvent.click(screen.getByRole('button', { name: 'Tare' }));
    expect(screen.getByText(/Tare impossible/).textContent).toContain('planche vide');
    await load(PERSON, 50);
    expect(text('total-kg')).toBe('74,0 kg');
  });

  it('keeps the tare when the screen is left and opened again', async () => {
    const { connect, load, renderScreen } = rig({ load: PAD });
    const first = renderScreen();
    await connect();
    await load(PAD, 1500);
    fireEvent.click(screen.getByRole('button', { name: 'Tare' }));
    first.unmount();
    renderScreen();
    await load(PAD, 50);
    expect(text('total-kg')).toBe('0.0 kg');
  });

  it('switches to pounds, for the total, the sensors and the tare, and remembers it', async () => {
    const { settings, connect, load, renderScreen } = rig();
    renderScreen();
    await connect();
    fireEvent.click(screen.getByRole('radio', { name: 'lb' }));
    await load(PERSON, 1500);
    // 74 kg = 163.14 lb and 18 kg = 39.68 lb, within one count of the board and the display rounding.
    expect(text('total-kg')).toMatch(/^163\.[12] lb$/);
    expect(text('sensor-frontRight')).toMatch(/^39\.[67] lb$/);
    expect(settings.getState().weightUnit).toBe('lb');
  });
});

describe('<MeasureScreen/> recording (REC-01)', () => {
  const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
  const card = () => screen.getByRole('region', { name: 'Recording' });

  it('records, stops and saves', async () => {
    const { connect, load, renderScreen } = rig();
    renderScreen();
    await connect();
    fireEvent.click(button('Record'));
    expect(within(card()).getByRole('status').textContent).toBe('Recording');
    expect(screen.getByRole('timer').textContent).toBe('0:00');
    await load([18, 17, 20, 19], 100);
    fireEvent.click(button('Stop'));
    expect(within(card()).getByRole('status').textContent).toBe('Not saved yet');
    await act(async () => {
      fireEvent.click(button('Save the recording'));
      await flush();
    });
    expect(within(card()).getByRole('status').textContent).toBe('Saved');
    expect(button('Record').disabled).toBe(false);
  });

  it('a storage error says the recording is safe and offers an export', async () => {
    let broken = true;
    const { connect, renderScreen } = rig({
      saveFile: () => (broken ? Promise.reject(new Error('disk full')) : Promise.resolve('saved')),
    });
    renderScreen();
    await connect();
    fireEvent.click(button('Record'));
    fireEvent.click(button('Stop'));
    await act(async () => {
      fireEvent.click(button('Save the recording'));
      await flush();
    });
    expect(screen.getByRole('alert').textContent).toContain('still in memory');
    broken = false;
    await act(async () => {
      fireEvent.click(button('Export it now'));
      await flush();
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(within(card()).getByRole('status').textContent).toBe('Saved');
  });

  it('asks twice before it discards', async () => {
    const { connect, renderScreen } = rig();
    renderScreen();
    await connect();
    fireEvent.click(button('Record'));
    fireEvent.click(button('Stop'));
    fireEvent.click(button('Discard'));
    expect(within(card()).getByRole('status').textContent).toBe('Not saved yet');
    fireEvent.click(button('Discard for good'));
    expect(within(card()).getByRole('status').textContent).toBe('Not recording');
  });

  it('an unsaved recording stays reachable once the board is disconnected', async () => {
    const { store, connect, renderScreen } = rig();
    renderScreen();
    await connect();
    fireEvent.click(button('Record'));
    await act(async () => {
      await store.getState().disconnect();
    });
    expect(screen.getByRole('heading', { name: 'No board connected' })).toBeDefined();
    expect(button('Save the recording')).toBeDefined();
  });
});
