/**
 * Frame model, copied verbatim from spec §6.4.
 * Any change to these types needs an ADR in docs/adr/ (CLAUDE.md, invariant 3).
 *
 * Coordinates: the origin is the board centre, +x points to the user's right,
 * +y points to the board front (the power-button side). See spec §6.4 and PRT-17.
 */

export type Quad<T> = [tr: T, br: T, tl: T, bl: T];   // top-right, bottom-right, top-left, bottom-left

export interface Frame {
  seq: number;
  tUs: number;
  raw: Quad<number>;                 // 16-bit sensor values
  kg: Quad<number>;                  // calibrated per sensor
  totalKg: number;
  cop: { xMm: number; yMm: number } | null;   // null when totalKg < copMinKg
  button: boolean;
  temperatureRaw?: number;
  batteryRaw?: number;
  flags: { gapBefore?: boolean; lowBattery?: boolean; overload?: boolean; clamped?: boolean };
}
