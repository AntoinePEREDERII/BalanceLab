export type { Frame, Quad } from './frame.ts';

/** Sensor order used everywhere: reports, calibration and `Quad<T>` (spec §6.4). */
export const SENSOR_ORDER = ['tr', 'br', 'tl', 'bl'] as const;
