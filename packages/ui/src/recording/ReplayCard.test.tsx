import { ReplayTransport, type Blrec } from '@balancelab/transport';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConnectionStore } from '../connection/connection.ts';
import { ConnectionContext } from '../connection/connectionContext.ts';
import { createI18n, type Language } from '../i18n/index.ts';
import { formatDuration } from './formatDuration.ts';
import { ReplayCard } from './ReplayCard.tsx';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** A synthetic 90 s recording: two reports. */
const RECORDING: Blrec = {
  header: {
    format: 'blrec',
    version: 1,
    app: { name: 'BalanceLab', version: 'test' },
    transport: 'sim',
    device: { name: 'x' },
    calibration: null,
    startedAt: '2026-12-24T00:00:00.000Z',
  },
  records: [
    { t: 0, dir: 'in', bytes: Uint8Array.of(0x34) },
    { t: 90_000_000, dir: 'in', bytes: Uint8Array.of(0x34) },
  ],
};

async function rig(language: Language = 'en') {
  const scheduler = new VirtualScheduler();
  const replay = new ReplayTransport(RECORDING, { scheduler });
  await replay.open();
  const store = createConnectionStore({ paths: [] });
  const restart = vi.fn(() => Promise.resolve());
  store.setState({ pathId: 'replay', phase: 'streaming', replay, restart });
  render(
    <I18nextProvider i18n={createI18n(language)}>
      <ConnectionContext value={{ store, paths: [] }}>
        <ReplayCard replay={replay} />
      </ConnectionContext>
    </I18nextProvider>,
  );
  const advance = (ms: number) => {
    act(() => {
      scheduler.advance(ms);
      vi.advanceTimersByTime(250);
    });
  };
  return { replay, store, restart, advance };
}

describe('<ReplayCard/>', () => {
  it('pauses, plays and shows the position', async () => {
    const { replay, advance } = await rig();
    advance(65_000);
    expect(screen.getByText('1:05 / 1:30')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    expect(replay.paused).toBe(true);
    advance(10_000);
    expect(screen.getByText('1:05 / 1:30')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    advance(5000);
    expect(screen.getByText('1:10 / 1:30')).toBeDefined();
  });

  it('changes the speed', async () => {
    const { replay, advance } = await rig('fr');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: '1×' }).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: '4×' }));
    expect(replay.speed).toBe(4);
    advance(10_000);
    expect(screen.getByText('0:40 / 1:30')).toBeDefined();
    fireEvent.click(screen.getByRole('radio', { name: '0,5×' }));
    expect(replay.speed).toBe(0.5);
  });

  it('offers to play again at the end', async () => {
    const { store, restart } = await rig();
    act(() => {
      store.setState({ phase: 'ended' });
    });
    expect(screen.getByText('1:30 / 1:30')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(restart).toHaveBeenCalledOnce();
  });
});

describe('formatDuration', () => {
  it('writes minutes and seconds', () => {
    expect([0, 999, 1000, 61_500, 3_600_000].map(formatDuration)).toEqual([
      '0:00',
      '0:00',
      '0:01',
      '1:01',
      '60:00',
    ]);
  });
});
