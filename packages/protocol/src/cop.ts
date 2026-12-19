/**
 * Centre of pressure (spec §6.4). Origin at the board centre, +x to the
 * user's right, +y to the board front; the orientation is checked on J+21
 * (PRT-17).
 */
import type { Quad } from './result.ts';

/** PRT-17: sensor spacing, centre to centre, in millimetres. */
export interface BoardGeometry {
  /** Left-right spacing L (433 mm, two sources agree). */
  lengthMm: number;
  /** Front-back spacing W (228 or 238 mm, sources conflict). */
  widthMm: number;
}

/** PRT-17: W = 228 mm is a T2 choice until J+21 measures it. Keep it in the board profile. */
export const DEFAULT_GEOMETRY: Readonly<BoardGeometry> = { lengthMm: 433, widthMm: 228 };

/**
 * Below this total the COP is `null` (spec §6.4). Provisional default 2 kg,
 * about twice the board's total accuracy (PRT-16, ±9.1 N), until J+21.
 */
export const DEFAULT_COP_MIN_KG = 2;

export interface CopOptions {
  geometry?: BoardGeometry;
  copMinKg?: number;
}

export interface Cop {
  xMm: number;
  yMm: number;
}

const clamp = (v: number, half: number) => Math.min(half, Math.max(-half, v));

/**
 * Spec §6.4: x = (L/2)·((TR+BR)−(TL+BL))/total, y = (W/2)·((TR+TL)−(BR+BL))/total.
 * Returns `null` when the total is below `copMinKg`. A sensor below its 0 kg
 * point (negative, spec §11) can push the formula past the sensors; the
 * result is then held on the board's edge, since a COP cannot lie outside the
 * supports.
 */
export function computeCop(kg: Quad<number>, options: CopOptions = {}): Cop | null {
  const { lengthMm, widthMm } = options.geometry ?? DEFAULT_GEOMETRY;
  const min = options.copMinKg ?? DEFAULT_COP_MIN_KG;
  const [tr, br, tl, bl] = kg;
  const total = tr + br + tl + bl;
  if (!(total >= min) || total <= 0) return null;
  return {
    xMm: clamp(((lengthMm / 2) * (tr + br - (tl + bl))) / total, lengthMm / 2),
    yMm: clamp(((widthMm / 2) * (tr + tl - (br + bl))) / total, widthMm / 2),
  };
}
