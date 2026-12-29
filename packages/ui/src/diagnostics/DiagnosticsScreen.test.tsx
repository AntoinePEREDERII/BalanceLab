import { BoardSession } from '@balancelab/device';
import { SimTransport, type VirtualBoard } from '@balancelab/simulator';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { createConnectionStore } from '../connection/connection.ts';
import { ConnectionContext } from '../connection/connectionContext.ts';
import type { ConnectionPath } from '../connection/paths.ts';
import { createI18n, type Language } from '../i18n/index.ts';
import { DiagnosticsScreen } from './DiagnosticsScreen.tsx';

afterEach(cleanup);

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

function rig() {
  const scheduler = new VirtualScheduler();
  const boards: VirtualBoard[] = [];
  const simulator: ConnectionPath = {
    id: 'simulator',
    availability: { available: true },
    createTransport: () => {
      const sim = new SimTransport({ scheduler, seed: 7, profile: { noiseRaw: 0 } });
      sim.board.setLoad([18, 17, 20, 19]);
      boards.push(sim.board);
      return sim;
    },
  };
  const store = createConnectionStore({
    paths: [simulator],
    createSession: (transport, _playback, mode) =>
      new BoardSession({
        transport,
        scheduler,
        statusIntervalMs: 0,
        calibrationCache: { get: () => undefined, set: () => undefined },
        ...(mode === undefined ? {} : { mode }),
      }),
  });
  const run = async (ms: number) => {
    await act(async () => {
      for (let t = 0; t < ms; t++) {
        scheduler.advance(1);
        await flush();
      }
    });
  };
  const connect = async () => {
    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = store.getState().connect('simulator');
    });
    await run(400);
    await act(async () => {
      await done;
    });
  };
  const renderScreen = (language: Language = 'en') =>
    render(
      <I18nextProvider i18n={createI18n(language)}>
        <ConnectionContext value={{ store, paths: [simulator] }}>
          <DiagnosticsScreen />
        </ConnectionContext>
      </I18nextProvider>,
    );
  return { store, boards, run, connect, renderScreen };
}

const text = (id: string) => screen.getByTestId(id).textContent;

describe('Diagnostics screen (#44)', () => {
  it('asks to connect a board when there is none', () => {
    const { renderScreen } = rig();
    renderScreen();
    expect(screen.getByRole('heading', { name: 'No board connected' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /connection/i }).getAttribute('href')).toBe(
      '#/connect',
    );
  });

  it('shows the raw bytes of the simulated board in 0x34 (PRT-04, PRT-05, PRT-09)', async () => {
    const { boards, connect, run, renderScreen } = rig();
    renderScreen();
    await connect();
    await run(300);
    expect(text('diag-report-id')).toBe('0x34');
    expect(text('diag-extension-id')).toMatch(/04 02$/);
    expect(text('diag-calibration').split(' ')).toHaveLength(0x20);
    expect(text('diag-calibration-source')).toBe('Read from the board');
    const battery = boards[0]?.battery.batteryRaw ?? -1;
    expect(text('diag-battery-byte')).toBe(`0x${battery.toString(16).toUpperCase()}`);
    expect(text('diag-temperature-byte')).toMatch(/^0x[0-9A-F]{2}$/);
    expect(text('diag-adapter')).toBe('Simulator');
  });

  it('switches to 0x32: the board sends 8-byte reports with no battery byte', async () => {
    const { boards, connect, run, renderScreen } = rig();
    renderScreen();
    await connect();
    fireEvent.click(screen.getByLabelText('0x32: 8 extension bytes'));
    await run(600);
    expect(boards).toHaveLength(2);
    expect(boards[1]?.mode).toBe(0x32);
    expect(text('diag-report-id')).toBe('0x32');
    expect(text('diag-battery-byte')).toBe('Not in this mode');
    expect(text('diag-temperature-byte')).toBe('Not in this mode');
  });

  it('requests a status report and shows its battery byte (PRT-24, PRT-26)', async () => {
    const { boards, connect, run, renderScreen } = rig();
    renderScreen();
    await connect();
    expect(text('diag-status-battery')).toBe('battery 0xC0, low flag: no');
    boards[0]?.setBattery({ statusBattery: 0x41, batteryLow: true });
    await run(10);
    expect(text('diag-status-battery')).toBe('battery 0xC0, low flag: no');
    fireEvent.click(screen.getByRole('button', { name: 'Request a status report' }));
    await run(100);
    expect(text('diag-status-battery')).toBe('battery 0x41, low flag: yes');
  });

  it('is translated into French', async () => {
    const { connect, run, renderScreen } = rig();
    renderScreen('fr');
    await connect();
    await run(100);
    expect(screen.getByRole('heading', { name: 'Valeurs en direct' })).toBeTruthy();
    expect(text('diag-calibration-source')).toBe('Lue sur la planche');
  });
});
