/**
 * Calibration block, checksum and weight conversion
 * (docs/protocol/data-and-conversion.md, memory-and-init.md).
 */
import { CALIBRATION_LENGTH } from './memory.ts';
import { err, ok, type Quad, type Result } from './result.ts';

/** PRT-05: raw values of each sensor at 0, 17 and 34 kg, order TR, BR, TL, BL. */
export interface Calibration {
  kg0: Quad<number>;
  kg17: Quad<number>;
  kg34: Quad<number>;
}

export interface ConversionOptions {
  /**
   * Spec §11: a sensor below its 0 kg point keeps its negative value; below
   * −extremeNegativeKg the result is flagged `clamped`. Provisional default
   * 1 kg, about the board's total accuracy (PRT-16, ±9.1 N), until J+21.
   */
  extremeNegativeKg?: number;
  /** PRT-18 (research): total above which the result is flagged `overload`. */
  ratedLoadKg?: number;
}

export const DEFAULT_EXTREME_NEGATIVE_KG = 1;
export const DEFAULT_RATED_LOAD_KG = 150;

export interface Weights {
  kg: Quad<number>;
  /** Sum of the four sensors (PRT-06). */
  totalKg: number;
  /** A sensor is below −extremeNegativeKg. */
  clamped: boolean;
  /** totalKg is above the rated load. */
  overload: boolean;
}

const u16be = (b: Uint8Array, i: number): number => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const quadAt = (b: Uint8Array, at: number): Quad<number> => [
  u16be(b, at),
  u16be(b, at + 2),
  u16be(b, at + 4),
  u16be(b, at + 6),
];
const isU16 = (n: number) => Number.isInteger(n) && n >= 0 && n <= 0xffff;
const SENSORS = ['TR', 'BR', 'TL', 'BL'] as const;

/**
 * PRT-06: the points must rise for every sensor (c0 < c17 < c34), or the
 * conversion would divide by zero or invert.
 */
export function validateCalibration(c: Calibration): Result<Calibration> {
  for (let i = 0; i < 4; i++) {
    const c0 = c.kg0[i] ?? 0;
    const c17 = c.kg17[i] ?? 0;
    const c34 = c.kg34[i] ?? 0;
    if (!(c0 < c17 && c17 < c34)) {
      return err(
        'bad-calibration',
        `sensor ${SENSORS[i] ?? '?'}: points ${String(c0)}, ${String(c17)}, ${String(c34)} do not rise (PRT-06)`,
      );
    }
  }
  return ok(c);
}

/** PRT-05: parses and validates the 24-byte block read at 0xA40024. */
export function parseCalibration(block: Uint8Array): Result<Calibration> {
  if (block.length !== CALIBRATION_LENGTH) {
    return err(
      'bad-length',
      `calibration block has ${String(block.length)} bytes, expected 24 (PRT-05)`,
    );
  }
  return validateCalibration({
    kg0: quadAt(block, 0),
    kg17: quadAt(block, 8),
    kg34: quadAt(block, 16),
  });
}

/** PRT-05: the 24-byte block for a calibration (used by the simulator). */
export function encodeCalibration(c: Calibration): Result<Uint8Array> {
  const values = [...c.kg0, ...c.kg17, ...c.kg34];
  if (!values.every(isU16)) return err('invalid-field', 'calibration values must fit in 16 bits');
  const out = new Uint8Array(CALIBRATION_LENGTH);
  values.forEach((v, i) => {
    out[i * 2] = v >> 8;
    out[i * 2 + 1] = v & 0xff;
  });
  return ok(out);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** Standard CRC-32 (zlib/IEEE, reflected polynomial 0xEDB88320). */
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * PRT-34: checksum over the calibration block (0x24–0x3B), then the header
 * bytes 0x20–0x21, then 0x60–0x61.
 */
export function calibrationChecksum(
  block: Uint8Array,
  header: Uint8Array,
  reference: Uint8Array,
): Result<number> {
  if (block.length !== CALIBRATION_LENGTH || header.length !== 2 || reference.length !== 2) {
    return err(
      'bad-length',
      'checksum needs 24 calibration bytes, 2 header bytes and 2 reference bytes',
    );
  }
  const all = new Uint8Array(28);
  all.set(block, 0);
  all.set(header, 24);
  all.set(reference, 26);
  return ok(crc32(all));
}

/** The 32 bytes read at 0xA40020 (header, block, checksum) and the 2 at 0xA40060. */
export interface CalibrationRead {
  calibration: Calibration;
  /** PRT-34: reference temperature for PRT-19. */
  referenceTemperature: number;
  /** PRT-34: reference battery byte at 0xA40021. */
  referenceBattery: number;
  /**
   * PRT-34 (probable, single-source): whether the stored CRC matches. A
   * mismatch is a warning, not fatal, until J+21 confirms the algorithm.
   */
  checksumOk: boolean;
}

/**
 * Parses the calibration read of PRT-32 step 4: `region` is 0xA40020–0xA4003F
 * (32 bytes), `reference` is 0xA40060–0xA40061.
 */
export function parseCalibrationRead(
  region: Uint8Array,
  reference: Uint8Array,
): Result<CalibrationRead> {
  if (region.length !== 32 || reference.length !== 2) {
    return err('bad-length', 'expected 32 bytes at 0xA40020 and 2 bytes at 0xA40060 (PRT-34)');
  }
  const block = region.slice(4, 28);
  const calibration = parseCalibration(block);
  if (!calibration.ok) return calibration;
  const crc = calibrationChecksum(block, region.slice(0, 2), reference);
  /* v8 ignore next -- the lengths are fixed above */
  if (!crc.ok) return crc;
  const stored = ((u16be(region, 28) << 16) | u16be(region, 30)) >>> 0;
  return ok({
    calibration: calibration.value,
    referenceTemperature: reference[0] ?? 0,
    referenceBattery: region[1] ?? 0,
    checksumOk: stored === crc.value,
  });
}

/** PRT-06: one sensor, piecewise-linear; negative below c0, extended above c34. */
export function toKg(raw: number, c0: number, c17: number, c34: number): number {
  return raw < c17 ? (17 * (raw - c0)) / (c17 - c0) : 17 + (17 * (raw - c17)) / (c34 - c17);
}

/**
 * PRT-06: converts four raw values with a validated calibration. Never
 * clamps; flags extreme negative sensors and overload instead (spec §11).
 */
export function convert(
  raw: Quad<number>,
  c: Calibration,
  options: ConversionOptions = {},
): Weights {
  const extreme = options.extremeNegativeKg ?? DEFAULT_EXTREME_NEGATIVE_KG;
  const rated = options.ratedLoadKg ?? DEFAULT_RATED_LOAD_KG;
  const kg = raw.map((r, i) =>
    toKg(r, c.kg0[i] ?? 0, c.kg17[i] ?? 0, c.kg34[i] ?? 0),
  ) as Quad<number>;
  const totalKg = kg[0] + kg[1] + kg[2] + kg[3];
  return {
    kg,
    totalKg,
    clamped: kg.some((v) => v < -extreme),
    overload: totalKg > rated,
  };
}
