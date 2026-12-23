import { describe, expect, it } from 'vitest';
import {
  ADDR_CALIBRATION,
  ADDR_CALIBRATION_CHECKSUM,
  ADDR_CALIBRATION_HEADER,
  ADDR_REFERENCE_TEMPERATURE,
  CALIBRATION_LENGTH,
  CALIBRATION_READ_LENGTH,
  EEPROM_SIZE,
  extensionInitReports,
  isBoardExtensionId,
} from './memory.ts';
import { encodeOutput } from './output.ts';

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ');

describe('memory map', () => {
  it('PRT-05/PRT-34: calibration addresses', () => {
    expect(ADDR_CALIBRATION).toBe(0xa40024);
    expect(CALIBRATION_LENGTH).toBe(24);
    expect(ADDR_CALIBRATION_CHECKSUM).toBe(ADDR_CALIBRATION + CALIBRATION_LENGTH);
    expect(ADDR_CALIBRATION_HEADER + CALIBRATION_READ_LENGTH).toBe(ADDR_CALIBRATION_CHECKSUM + 4);
    expect(ADDR_REFERENCE_TEMPERATURE).toBe(0xa40060);
    expect(EEPROM_SIZE).toBe(0x1700); // PRT-35
  });

  it('PRT-04: the board ID ends with 04 02', () => {
    expect(isBoardExtensionId(Uint8Array.of(0x00, 0x00, 0xa4, 0x20, 0x04, 0x02))).toBe(true);
    expect(isBoardExtensionId(Uint8Array.of(0x00, 0x00, 0xa4, 0x20, 0x00, 0x00))).toBe(false);
    expect(isBoardExtensionId(Uint8Array.of(0x04, 0x02))).toBe(false);
  });

  it('PRT-32: init writes 0x55 to 0xA400F0, 0x00 to 0xA400FB, then reads ID and calibration', () => {
    const bytes = extensionInitReports().map((r) => {
      const e = encodeOutput(r);
      if (!e.ok) throw e.error;
      return hex(e.value.slice(0, 7));
    });
    expect(bytes).toEqual([
      '16 04 a4 00 f0 01 55',
      '16 04 a4 00 fb 01 00',
      '17 04 a4 00 fa 00 06',
      '17 04 a4 00 20 00 20',
      '17 04 a4 00 60 00 02',
    ]);
  });
});
