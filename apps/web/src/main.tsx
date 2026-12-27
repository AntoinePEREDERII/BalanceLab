import {
  App,
  createSimulatorController,
  standardPaths,
  webSerialLink,
  type WebSerialLike,
} from '@balancelab/ui';
import '@balancelab/ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('BalanceLab: #root element missing from index.html');
}

// Spec §7.4: Web Serial carries the Link in Chrome and Edge; Firefox and Safari get the simulator.
// The web demo always shows the simulator control panel (#23).
const simulator = createSimulatorController();
const connectionPaths = standardPaths({
  link: webSerialLink('serial' in navigator ? (navigator.serial as WebSerialLike) : undefined),
  bluetooth: { available: false, reason: 'desktop-only' },
  simulator,
});

createRoot(root).render(
  <StrictMode>
    <App
      versionLabel={`${import.meta.env.MODE === 'production' ? '' : 'dev · '}web`}
      connectionPaths={connectionPaths}
      startOn="simulator"
      simulator={simulator}
    />
  </StrictMode>,
);
