import {
  App,
  createSimulatorController,
  SIMULATOR_DEMO_LOAD_KG,
  standardPaths,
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
const simulator = createSimulatorController({ demoLoadKg: SIMULATOR_DEMO_LOAD_KG });
const connectionPaths = standardPaths({
  link: {
    available: false,
    reason: 'serial' in navigator ? 'not-in-this-version' : 'browser-unsupported',
  },
  bluetooth: { available: false, reason: 'desktop-only' },
  simulator,
});

createRoot(root).render(
  <StrictMode>
    <App
      versionLabel={`${import.meta.env.MODE === 'production' ? '' : 'dev · '}web`}
      connectionPaths={connectionPaths}
      simulator={simulator}
    />
  </StrictMode>,
);
