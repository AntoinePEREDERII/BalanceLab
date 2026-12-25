/**
 * Development-only gallery: renders components with scripted fakes, for
 * screenshots and manual checks. Not built (vite.config.ts builds index.html and flasher.html
 * only), so it never reaches the web demo.
 *
 * /gallery.html?view=pairing&scenario=board-not-found&lang=fr&theme=dark
 */
import {
  PairingAssistant,
  type PairingBridge,
  type PairingOptions,
  type PairingStep,
  UiProvider,
} from '@balancelab/ui';
import '@balancelab/ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const params = new URLSearchParams(window.location.search);
const scenario = params.get('scenario') ?? 'success';
const language = params.get('lang') === 'fr' ? 'fr' : 'en';
document.documentElement.dataset['theme'] = params.get('theme') === 'dark' ? 'dark' : 'light';
document.documentElement.lang = language;

const SCRIPT: PairingStep[] = [
  { step: 'scanning', round: 1 },
  { step: 'scanning', round: 2 },
  { step: 'found' },
  { step: 'authenticating', pinSource: 'host-address-reversed', attempt: 1 },
  { step: 'enablingHidService' },
  { step: 'waitingForHid' },
  { step: 'paired' },
];

/** Plays the script; `scenario` decides where it stops (simulated, no Bluetooth). */
const fakeBridge: PairingBridge = {
  pair: ({ onStep, signal }: PairingOptions) =>
    new Promise((resolve, reject) => {
      const stopAt = scenario === 'running' ? 4 : scenario === 'success' ? SCRIPT.length : 3;
      let index = 0;
      const timer = window.setInterval(() => {
        const step = SCRIPT[index];
        if (index < stopAt && step !== undefined) {
          onStep(step);
          index += 1;
          return;
        }
        if (scenario === 'running') return;
        window.clearInterval(timer);
        if (scenario === 'success') {
          resolve({ pinSource: 'host-address-reversed', authAttempts: 1, diagnostics: [] });
        } else {
          reject(
            Object.assign(new Error('pairing failed (simulated)'), {
              kind: 'bluetooth',
              failure: scenario,
              diagnostics: [
                { tMs: 0, event: 'inquiry round 1: no board (simulated)' },
                { tMs: 10240, event: 'inquiry round 2: no board (simulated)' },
              ],
            }),
          );
        }
      }, 150);
      signal.addEventListener('abort', () => {
        window.clearInterval(timer);
        reject(new DOMException('cancelled', 'AbortError'));
      });
    }),
};

const root = document.getElementById('root');
if (root === null) throw new Error('gallery: #root missing');

createRoot(root).render(
  <StrictMode>
    <UiProvider language={language}>
      <main className="min-h-screen bg-bg p-8">
        <PairingAssistant
          bridge={fakeBridge}
          onUseLink={() => {
            console.info('gallery: use the Link');
          }}
        />
      </main>
    </UiProvider>
  </StrictMode>,
);
