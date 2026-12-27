import { App, standardPaths } from '@balancelab/ui';
import '@balancelab/ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { saveRecording } from './saveRecording.ts';
import { openInBrowser } from './external.ts';
import { platformFromUserAgent } from './platform.ts';
import { desktopSimulator } from './simulator.ts';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('BalanceLab: #root element missing from index.html');
}

// The serial Link (#15) and Bluetooth direct (#18, #57) adapters are wired in their own issues.
const simulator = desktopSimulator(import.meta.env.DEV);
const connectionPaths = standardPaths({
  link: { available: false, reason: 'not-in-this-version' },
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
