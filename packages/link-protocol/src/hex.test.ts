import { describe, expect, it } from 'vitest';
import { formatAddress, fromHex, parseAddress, toHex } from './hex.ts';

describe('hex helpers', () => {
  it('round-trips bytes', () => {
    expect(toHex(fromHex('00ff10'))).toBe('00ff10');
    expect(fromHex('').length).toBe(0);
  });

  it('rejects odd or non-hex text', () => {
    expect(() => fromHex('abc')).toThrow(RangeError);
    expect(() => fromHex('zz')).toThrow(RangeError);
  });

  it('parses and formats Bluetooth addresses in display order', () => {
    expect([...parseAddress('00:1E:35:01:02:03')]).toEqual([0x00, 0x1e, 0x35, 0x01, 0x02, 0x03]);
    expect(formatAddress(Uint8Array.of(0x24, 0x0a, 0xc4, 0, 0x11, 0x22))).toBe('24:0a:c4:00:11:22');
  });

  it('rejects malformed addresses', () => {
    expect(() => parseAddress('00:1e:35:01:02')).toThrow(RangeError);
    expect(() => parseAddress('00-1e-35-01-02-03')).toThrow(RangeError);
  });
});
