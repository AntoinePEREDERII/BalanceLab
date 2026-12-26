import { App, standardPaths, tauriSerialLink } from '@balancelab/ui';
import '@balancelab/ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { tauriApi } from './bt-hid.ts';
import { openInBrowser } from './external.ts';
import { platformFromUserAgent } from './platform.ts';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('BalanceLab: #root element missing from index.html');
}

// The Link over the native serial commands (#15, #117). Bluetooth direct (#18, #57) comes in its own issue.
const connectionPaths = standardPaths({
  link: tauriSerialLink(tauriApi),
  bluetooth: { available: false, reason: 'not-in-this-version' },
});

createRoot(root).render(
  <StrictMode>
    <App
      versionLabel="desktop"
      platform={platformFromUserAgent(navigator.userAgent)}
      connectionPaths={connectionPaths}
      openExternal={(url) => {
        openInBrowser(url);
      }}
    />
  </StrictMode>,
);
