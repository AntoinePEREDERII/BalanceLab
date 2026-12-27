import { App, standardPaths, tauriSerialLink } from '@balancelab/ui';
import '@balancelab/ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { tauriApi } from './bt-hid.ts';
import { saveRecording } from './saveRecording.ts';
import { openInBrowser } from './external.ts';
import { platformFromUserAgent } from './platform.ts';
import { desktopSimulator } from './simulator.ts';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('BalanceLab: #root element missing from index.html');
}

// The Link over the native serial commands (#15, #117). Bluetooth direct (#18, #57) comes in its own issue.
const simulator = desktopSimulator(import.meta.env.DEV);
const connectionPaths = standardPaths({
  link: tauriSerialLink(tauriApi),
  bluetooth: { available: false, reason: 'not-in-this-version' },
  ...(simulator === undefined ? {} : { simulator }),
});

createRoot(root).render(
  <StrictMode>
    <App
      versionLabel="desktop"
      platform={platformFromUserAgent(navigator.userAgent)}
      connectionPaths={connectionPaths}
      saveFile={saveRecording}
      openExternal={(url) => {
        openInBrowser(url);
      }}
      {...(simulator === undefined ? {} : { simulator })}
    />
  </StrictMode>,
);
