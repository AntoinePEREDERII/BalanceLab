import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import vectors from '../../../firmware/esp32-link/protocol/vectors.json';
import { cobsDecode, cobsEncode, cobsMaxEncodedLength } from './cobs.ts';
import { fromHex, toHex } from './hex.ts';

describe('COBS', () => {
  it.each(vectors.cobs)('encodes $decoded as the shared vector', ({ decoded, encoded }) => {
    expect(toHex(cobsEncode(fromHex(decoded)))).toBe(encoded);
  });

  it.each(vectors.cobs)('decodes $encoded as the shared vector', ({ decoded, encoded }) => {
    const out = cobsDecode(fromHex(encoded));
    expect(out.ok && toHex(out.data)).toBe(decoded);
  });

  it('rejects a code byte that points past the end', () => {
    expect(cobsDecode(Uint8Array.of(0x05, 0x01, 0x02)).ok).toBe(false);
  });

  it('rejects a zero byte inside encoded data', () => {
    expect(cobsDecode(Uint8Array.of(0x02, 0x00)).ok).toBe(false);
    expect(cobsDecode(Uint8Array.of(0x00)).ok).toBe(false);
  });

  it('rejects empty input', () => {
    expect(cobsDecode(new Uint8Array()).ok).toBe(false);
  });

  it('property: decode(encode(x)) = x, output has no zero and respects the bound', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 1200 }), (data) => {
        const enc = cobsEncode(data);
        expect(enc.includes(0)).toBe(false);
        expect(enc.length).toBeLessThanOrEqual(cobsMaxEncodedLength(data.length));
        const dec = cobsDecode(enc);
        expect(dec.ok && toHex(dec.data)).toBe(toHex(data));
      }),
    );
  });
});
