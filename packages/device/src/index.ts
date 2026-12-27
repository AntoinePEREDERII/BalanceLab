export type { Frame, Quad } from './frame.ts';

/** Sensor order used everywhere: reports, calibration and `Quad<T>` (spec §6.4). */
export const SENSOR_ORDER = ['tr', 'br', 'tl', 'bl'] as const;

export { MemoryCalibrationCache, type CalibrationCache } from './calibration-cache.ts';
export {
  BoardSession,
  DeviceError,
  type BoardDiagnostics,
  type BoardSessionOptions,
  type DeviceErrorCode,
  type ReconnectOptions,
  type SessionEvent,
  type SessionState,
  type StatusReading,
} from './session.ts';
export type { SessionStats } from './stats.ts';
