/**
 * Menu entries of spec §5, in order. Lab is experimental and hidden by default.
 * Connection (#21) follows Home: every module needs a board first.
 */
export const SCREENS = [
  'home',
  'connect',
  'measure',
  'health',
  'games',
  'controller',
  'lab',
  'diagnostics',
  'settings',
  'about',
] as const;

export type Screen = (typeof SCREENS)[number];

/** Lab and Diagnostics (#44, a developer setting) are hidden unless switched on. */
export function visibleScreens(showLab: boolean, showDiagnostics = false): Screen[] {
  return SCREENS.filter(
    (screen) => (screen !== 'lab' || showLab) && (screen !== 'diagnostics' || showDiagnostics),
  );
}
