import { useSyncExternalStore } from 'react';
import { visibleScreens, type Screen } from '../screens.ts';

/**
 * Hash routes (`#/measure`) work the same in the web build, under any
 * GitHub Pages sub-path, and in the Tauri webview.
 */
export function hrefFor(screen: Screen): string {
  return `#/${screen}`;
}

export function screenFromHash(hash: string, showLab: boolean, showDiagnostics = false): Screen {
  const name = hash.replace(/^#\/?/, '');
  return visibleScreens(showLab, showDiagnostics).find((screen) => screen === name) ?? 'home';
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
  };
}

export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash);
}
