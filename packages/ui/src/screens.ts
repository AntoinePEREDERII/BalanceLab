/** Menu entries of spec §5, in order. Lab is experimental and hidden by default. */
export const SCREENS = [
  'home',
  'measure',
  'health',
  'games',
  'controller',
  'lab',
  'settings',
  'about',
] as const;

export type Screen = (typeof SCREENS)[number];

export function visibleScreens(showLab: boolean): Screen[] {
  return SCREENS.filter((screen) => screen !== 'lab' || showLab);
}
