import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n, type Language } from '../i18n/index.ts';
import { PairingAssistant } from './PairingAssistant.tsx';
import type { PairingBridge, PairingOptions, PairingOutcome, PairingStep } from './pairing.ts';

afterEach(cleanup);

/** A bridge the test drives by hand: steps, then resolve or reject. */
function manualBridge() {
  let onStep: (step: PairingStep) => void = () => undefined;
  let resolve: (outcome: PairingOutcome) => void = () => undefined;
  let reject: (error: unknown) => void = () => undefined;
  let signal: AbortSignal | undefined;
  const pair = vi.fn((options: PairingOptions) => {
    onStep = options.onStep;
    signal = options.signal;
    return new Promise<PairingOutcome>((res, rej) => {
      resolve = res;
      reject = rej;
      options.signal.addEventListener('abort', () => {
        rej(new DOMException('cancelled', 'AbortError'));
      });
    });
  });
  const bridge: PairingBridge = { pair };
  return {
    bridge,
    pair,
    step: (s: PairingStep) => {
      act(() => {
        onStep(s);
      });
    },
    succeed: async () => {
      // eslint-disable-next-line @typescript-eslint/require-await
      await act(async () => {
        resolve({ pinSource: 'host-address-reversed', authAttempts: 1, diagnostics: [] });
      });
    },
    fail: async (error: unknown) => {
      // eslint-disable-next-line @typescript-eslint/require-await
      await act(async () => {
        reject(error);
      });
    },
    signal: () => signal,
  };
}

function renderAssistant(bridge: PairingBridge, language: Language = 'en') {
  const onUseLink = vi.fn();
  const onPaired = vi.fn();
  render(
    <I18nextProvider i18n={createI18n(language)}>
      <PairingAssistant bridge={bridge} onUseLink={onUseLink} onPaired={onPaired} />
    </I18nextProvider>,
  );
  return { onUseLink, onPaired };
}

describe('<PairingAssistant/>', () => {
  it('starts with the SYNC instructions and a start button', () => {
    const { bridge, pair } = manualBridge();
    renderAssistant(bridge);
    expect(screen.getByRole('heading', { name: 'Pair the board over Bluetooth' })).toBeDefined();
    expect(screen.getByText(/Press the SYNC button/)).toBeDefined();
    expect(pair).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Start pairing' }));
    expect(pair).toHaveBeenCalledOnce();
  });

  it.each([
    ['en', /Only one board should be in SYNC mode: the first board found is the one paired\./],
    [
      'fr',
      /Une seule planche doit être en mode SYNC : la première trouvée est celle qui est appairée\./,
    ],
  ] as const)('says in %s that only one board should be in SYNC mode', (language, line) => {
    const { bridge } = manualBridge();
    renderAssistant(bridge, language);
    expect(screen.getByText(line)).toBeDefined();
  });

  it('shows the live step, then success', async () => {
    const fake = manualBridge();
    const { onPaired } = renderAssistant(fake.bridge);
    fireEvent.click(screen.getByRole('button', { name: 'Start pairing' }));
    fake.step({ step: 'scanning', round: 2 });
    expect(screen.getByRole('status').textContent).toBe('Looking for the board (round 2)…');
    fake.step({ step: 'authenticating', pinSource: 'host-address-reversed', attempt: 2 });
    expect(screen.getByRole('status').textContent).toBe('Pairing with the board (attempt 2)…');
    const stages = screen.getAllByRole('listitem').map((li) => li.getAttribute('data-state'));
    expect(stages).toEqual(['done', 'current', 'pending', 'pending']);
    await fake.succeed();
    expect(screen.getByRole('heading', { name: 'The board is paired' })).toBeDefined();
    expect(onPaired).toHaveBeenCalledOnce();
  });

  it('cancels through the AbortSignal and returns to the start', async () => {
    const fake = manualBridge();
    renderAssistant(fake.bridge);
    fireEvent.click(screen.getByRole('button', { name: 'Start pairing' }));
    // eslint-disable-next-line @typescript-eslint/require-await
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    });
    expect(fake.signal()?.aborted).toBe(true);
    expect(screen.getByRole('button', { name: 'Start pairing' })).toBeDefined();
  });

  it('explains a failure with its advice, then offers retry and the Link', async () => {
    const fake = manualBridge();
    const { onUseLink } = renderAssistant(fake.bridge);
    fireEvent.click(screen.getByRole('button', { name: 'Start pairing' }));
    await fake.fail({
      kind: 'bluetooth',
      failure: 'board-not-found',
      advice: ['not-a-balance-board', 'press-sync-and-retry', 'use-link'],
      diagnostics: [{ tMs: 0, event: 'inquiry 1: Nintendo RVL-CNT-01' }],
    });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('No board answered.');
    expect(alert.textContent).toContain('a Wii Remote');
    expect(screen.getByTestId('pairing-diagnostics').textContent).toContain(
      'inquiry 1: Nintendo RVL-CNT-01',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Use the BalanceLab Link' }));
    expect(onUseLink).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(fake.pair).toHaveBeenCalledTimes(2);
  });

  it('speaks French', async () => {
    const fake = manualBridge();
    renderAssistant(fake.bridge, 'fr');
    fireEvent.click(screen.getByRole('button', { name: "Lancer l'appairage" }));
    await fake.fail({ kind: 'bluetooth', failure: 'no-adapter' });
    expect(screen.getByRole('alert').textContent).toContain('Aucun adaptateur Bluetooth');
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDefined();
  });
});
