import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  calibrationChecksum,
  convert,
  crc32,
  encodeCalibration,
  parseCalibration,
  parseCalibrationRead,
  toKg,
  validateCalibration,
  type Calibration,
} from './calibration.ts';

const ok = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

/** Synthetic calibration (not from any real board). */
const CAL: Calibration = {
  kg0: [1000, 1100, 1200, 1300],
  kg17: [3000, 2800, 3200, 3300],
  kg34: [5000, 4500, 5200, 5300],
};

describe('PRT-05 calibration block (hand-computed)', () => {
  it('prt05_calibration_layout: 0 kg x4, 17 kg x4, 34 kg x4, u16 big-endian, TR BR TL BL', () => {
    const block = Uint8Array.of(
      0x03, 0xe8, 0x04, 0x4c, 0x04, 0xb0, 0x05, 0x14,
      0x0b, 0xb8, 0x0a, 0xf0, 0x0c, 0x80, 0x0c, 0xe4,
      0x13, 0x88, 0x11, 0x94, 0x14, 0x50, 0x14, 0xb4,
    ); // prettier-ignore
    expect(ok(parseCalibration(block))).toEqual(CAL);
    expect(ok(encodeCalibration(CAL))).toEqual(block);
  });

  it('refuses a block of the wrong length', () => {
    const r = parseCalibration(new Uint8Array(23));
    expect(!r.ok && r.error.code).toBe('bad-length');
  });

  it.each([
    ['c17 = c0', { ...CAL, kg17: [1000, 2800, 3200, 3300] }],
    ['c34 < c17 on BL', { ...CAL, kg34: [5000, 4500, 5200, 3000] }],
    ['all zero', { kg0: [0, 0, 0, 0], kg17: [0, 0, 0, 0], kg34: [0, 0, 0, 0] }],
  ] as [string, Calibration][])(
    'PRT-06: refuses a calibration that does not rise (%s)',
    (_n, c) => {
      const r = validateCalibration(c);
      expect(!r.ok && r.error.code).toBe('bad-calibration');
      const block = encodeCalibration(c);
      if (block.ok) expect(!parseCalibration(block.value).ok).toBe(true);
    },
  );

  it('encode refuses values over 16 bits', () => {
    const r = encodeCalibration({ ...CAL, kg34: [5000, 4500, 5200, 0x10000] });
    expect(!r.ok && r.error.code).toBe('invalid-field');
  });
});

describe('PRT-34 calibration checksum', () => {
  it('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  const block = (): Uint8Array => ok(encodeCalibration(CAL));
  const region = (crc: number): Uint8Array => {
    const r = new Uint8Array(32);
    r.set([0x01, 0x69, 0x00, 0x00], 0);
    r.set(block(), 4);
    r.set([crc >>> 24, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff], 28);
    return r;
  };
  const reference = Uint8Array.of(0x1a, 0x01);

  it('prt34_calibration_checksum: CRC over 0x24–0x3B, 0x20–0x21, 0x60–0x61', () => {
    const all = new Uint8Array([...block(), 0x01, 0x69, 0x1a, 0x01]);
    const crc = ok(calibrationChecksum(block(), Uint8Array.of(0x01, 0x69), reference));
    expect(crc).toBe(crc32(all));
    const read = ok(parseCalibrationRead(region(crc), reference));
    expect(read).toEqual({
      calibration: CAL,
      referenceTemperature: 0x1a,
      referenceBattery: 0x69,
      checksumOk: true,
    });
  });

  it('prt34_calibration_checksum: a corrupted checksum is reported, not fatal', () => {
    const crc = ok(calibrationChecksum(block(), Uint8Array.of(0x01, 0x69), reference));
    expect(ok(parseCalibrationRead(region(crc ^ 1), reference)).checksumOk).toBe(false);
  });

  it('refuses wrong lengths and a calibration that does not rise', () => {
    const a = calibrationChecksum(block(), new Uint8Array(1), reference);
    expect(!a.ok && a.error.code).toBe('bad-length');
    const b = parseCalibrationRead(new Uint8Array(31), reference);
    expect(!b.ok && b.error.code).toBe('bad-length');
    const c = parseCalibrationRead(new Uint8Array(32), reference);
    expect(!c.ok && c.error.code).toBe('bad-calibration');
  });
});

describe('PRT-06 weight conversion (hand-computed)', () => {
  it('prt06_piecewise_conversion: exact at the points, linear in each segment', () => {
    expect(toKg(1000, 1000, 3000, 5000)).toBe(0);
    expect(toKg(2000, 1000, 3000, 5000)).toBe(8.5);
    expect(toKg(3000, 1000, 3000, 5000)).toBe(17);
    expect(toKg(3650, 1000, 2700, 4600)).toBe(25.5);
    expect(toKg(4600, 1000, 2700, 4600)).toBe(34);
  });

  it('prt06_piecewise_conversion: extended above 34 kg, negative below 0 kg', () => {
    expect(toKg(6000, 1000, 3000, 5000)).toBe(42.5);
    expect(toKg(0, 1000, 3000, 5000)).toBe(-8.5);
  });

  it('convert: total = sum; flags clamped and overload', () => {
    const w = convert([2000, 1950, 2200, 2300], CAL);
    expect(w.kg).toEqual([8.5, 8.5, 8.5, 8.5]);
    expect(w).toMatchObject({ totalKg: 34, clamped: false, overload: false });
    const neg = convert([900, 1100, 1200, 1300], CAL);
    expect(neg.kg[0]).toBeCloseTo(-0.85);
    expect(neg.clamped).toBe(false);
    expect(convert([500, 1100, 1200, 1300], CAL).clamped).toBe(true);
    expect(convert([900, 1100, 1200, 1300], CAL, { extremeNegativeKg: 0.5 }).clamped).toBe(true);
    const heavy = convert([12000, 11000, 12000, 12000], CAL);
    expect(heavy.overload).toBe(true);
    expect(convert([12000, 11000, 12000, 12000], CAL, { ratedLoadKg: 1000 }).overload).toBe(false);
  });
});

const arbSensor = fc
  .tuple(
    fc.integer({ min: 0, max: 20000 }),
    fc.integer({ min: 1, max: 20000 }),
    fc.integer({ min: 1, max: 20000 }),
  )
  .map(([c0, d1, d2]) => [c0, c0 + d1, c0 + d1 + d2] as const);
const arbCal: fc.Arbitrary<Calibration> = fc
  .tuple(arbSensor, arbSensor, arbSensor, arbSensor)
  .map((s) => ({
    kg0: [s[0][0], s[1][0], s[2][0], s[3][0]],
    kg17: [s[0][1], s[1][1], s[2][1], s[3][1]],
    kg34: [s[0][2], s[1][2], s[2][2], s[3][2]],
  }));
const u16 = fc.integer({ min: 0, max: 0xffff });

describe('calibration properties', () => {
  it('parse(encode(c)) = c for valid calibrations', async () => {
    await fc.assert(
      fc.property(arbCal, (c) => {
        expect(parseCalibration(ok(encodeCalibration(c)))).toEqual({ ok: true, value: c });
      }),
    );
  });

  it('PRT-06: conversion is strictly increasing in raw and continuous at 17 kg', async () => {
    await fc.assert(
      fc.property(arbSensor, u16, u16, ([c0, c17, c34], a, b) => {
        fc.pre(a !== b);
        const [lo, hi] = a < b ? [a, b] : [b, a];
        expect(toKg(lo, c0, c17, c34)).toBeLessThan(toKg(hi, c0, c17, c34));
        expect(toKg(c17 - 1, c0, c17, c34)).toBeLessThan(17);
        expect(toKg(c17, c0, c17, c34)).toBe(17);
      }),
    );
  });

  it('total = sum of the sensors', async () => {
    await fc.assert(
      fc.property(arbCal, fc.tuple(u16, u16, u16, u16), (c, raw) => {
        const w = convert(raw, c);
        expect(w.totalKg).toBe(w.kg[0] + w.kg[1] + w.kg[2] + w.kg[3]);
        expect(w.kg.every(Number.isFinite)).toBe(true);
      }),
    );
  });
});
