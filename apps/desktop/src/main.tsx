import { App } from '@balancelab/ui';
import '@balancelab/ui/styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { platformFromUserAgent } from './platform.ts';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('BalanceLab: #root element missing from index.html');
}

createRoot(root).render(
  <StrictMode>
    <App versionLabel="desktop" platform={platformFromUserAgent(navigator.userAgent)} />
  </StrictMode>,
);
