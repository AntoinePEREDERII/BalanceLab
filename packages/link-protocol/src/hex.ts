/** Lower-case hex of the bytes, no separators. */
export function toHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

/** Bytes from hex text without separators. */
export function fromHex(hex: string): Uint8Array {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new RangeError(`not an even-length hex string: ${hex}`);
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  return out;
}

const ADDRESS = /^[0-9a-fA-F]{2}(:[0-9a-fA-F]{2}){5}$/;

/** "AA:BB:CC:DD:EE:FF" (display order, most significant byte first) to 6 bytes in the same order. */
export function parseAddress(text: string): Uint8Array {
  if (!ADDRESS.test(text)) throw new RangeError(`not a Bluetooth address: ${text}`);
  return fromHex(text.replaceAll(':', ''));
}

/** 6 bytes, display order, to "aa:bb:cc:dd:ee:ff". */
export function formatAddress(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(':');
}
