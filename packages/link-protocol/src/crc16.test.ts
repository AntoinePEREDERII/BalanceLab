import { describe, expect, it } from 'vitest';
import vectors from '../../../firmware/esp32-link/protocol/vectors.json';
import { crc16CcittFalse } from './crc16.ts';

const ascii = (s: string) => new TextEncoder().encode(s);

describe('crc16CcittFalse', () => {
  it('gives the published check value 0x29B1 for "123456789"', () => {
    expect(crc16CcittFalse(ascii('123456789'))).toBe(0x29b1);
    expect(vectors.crc.check).toBe('0x29b1');
  });

  it('returns the initial value 0xFFFF for no data', () => {
    expect(crc16CcittFalse(new Uint8Array())).toBe(0xffff);
  });

  it('matches a hand-computed single byte', () => {
    // 0x00: init 0xFFFF, 8 shifts with poly 0x1021 -> 0xE1F0
    expect(crc16CcittFalse(Uint8Array.of(0x00))).toBe(0xe1f0);
  });

  it('can run over a sub-range', () => {
    const data = ascii('xx123456789yy');
    expect(crc16CcittFalse(data.subarray(2, 11))).toBe(0x29b1);
  });
});
