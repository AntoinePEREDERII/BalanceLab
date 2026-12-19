/**
 * Consistent Overhead Byte Stuffing (Cheshire and Baker, 1999). The encoded
 * form contains no 0x00 byte, so 0x00 can delimit frames on the serial line.
 */

/** Upper bound of the encoded length for `n` input bytes (no delimiter). */
export function cobsMaxEncodedLength(n: number): number {
  return n + Math.floor(n / 254) + 1;
}

export function cobsEncode(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(cobsMaxEncodedLength(data.length));
  let codeAt = 0;
  let at = 1;
  let code = 1;
  for (const byte of data) {
    if (byte === 0) {
      out[codeAt] = code;
      codeAt = at++;
      code = 1;
      continue;
    }
    out[at++] = byte;
    code++;
    if (code === 0xff) {
      out[codeAt] = code;
      codeAt = at++;
      code = 1;
    }
  }
  out[codeAt] = code;
  return out.slice(0, at);
}

export type CobsResult = { ok: true; data: Uint8Array } | { ok: false; reason: string };

/** Decodes one frame without its delimiter. Rejects any malformed input. */
export function cobsDecode(encoded: Uint8Array): CobsResult {
  if (encoded.length === 0) return { ok: false, reason: 'empty input' };
  const out = new Uint8Array(encoded.length);
  let n = 0;
  let at = 0;
  while (at < encoded.length) {
    const code = encoded[at] ?? 0;
    if (code === 0) return { ok: false, reason: `zero byte at ${String(at)}` };
    const end = at + code;
    if (end > encoded.length)
      return { ok: false, reason: `block at ${String(at)} runs past the end` };
    for (let i = at + 1; i < end; i++) {
      const byte = encoded[i] ?? 0;
      if (byte === 0) return { ok: false, reason: `zero byte at ${String(i)}` };
      out[n++] = byte;
    }
    at = end;
    // A block shorter than 254 data bytes stands for a zero, except at the end.
    if (code !== 0xff && at < encoded.length) out[n++] = 0;
  }
  return { ok: true, data: out.slice(0, n) };
}
