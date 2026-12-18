import type { RawReport } from '@balancelab/transport';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { SENSOR_ORDER, type Frame, type Quad } from './index.ts';

/*
 * Reference copy of spec §6.4. `pnpm typecheck` fails when the exported
 * model drifts from it. Change both only through an ADR (CLAUDE.md, invariant 3).
 */
type SpecQuad<T> = [tr: T, br: T, tl: T, bl: T];

interface SpecFrame {
  seq: number;
  tUs: number;
  raw: SpecQuad<number>;
  kg: SpecQuad<number>;
  totalKg: number;
  cop: { xMm: number; yMm: number } | null;
  button: boolean;
  temperatureRaw?: number;
  batteryRaw?: number;
  flags: { gapBefore?: boolean; lowBattery?: boolean; overload?: boolean; clamped?: boolean };
}

describe('Frame model (spec §6.4)', () => {
  it('matches the spec types exactly', () => {
    expectTypeOf<Quad<number>>().toEqualTypeOf<SpecQuad<number>>();
    expectTypeOf<Frame>().toEqualTypeOf<SpecFrame>();
  });

  it('shares the timestamp unit with RawReport', () => {
    expectTypeOf<Frame['tUs']>().toEqualTypeOf<RawReport['tUs']>();
  });

  it('orders sensors TR, BR, TL, BL', () => {
    expect(SENSOR_ORDER).toEqual(['tr', 'br', 'tl', 'bl']);
  });
});
