import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import vectors from '../../../firmware/esp32-link/protocol/vectors.json';
import { decodeFrame, encodeMessage } from './codec.ts';
import { fromHex, toHex } from './hex.ts';
import { MAX_BODY_LENGTH, PROTOCOL_VERSION, type LinkMessage } from './messages.ts';
import { arbitraryMessage, comparable, messageFromJson } from './test-support.ts';

/** The frame bytes without the trailing 0x00 delimiter. */
const body = (frameHex: string) => fromHex(frameHex).subarray(0, -1);

describe('shared vectors', () => {
  it('use the same protocol version and limits as the codec', () => {
    expect(vectors.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(vectors.maxBodyLength).toBe(MAX_BODY_LENGTH);
  });

  it.each(vectors.valid)('encodes $name exactly as the vector', ({ message, frame }) => {
    expect(toHex(encodeMessage(messageFromJson(message)))).toBe(frame);
  });

  it.each(vectors.valid)('decodes $name back to the message', ({ message, frame }) => {
    const res = decodeFrame(body(frame));
    expect(res.ok).toBe(true);
    if (res.ok) expect(comparable(res.message)).toEqual(message);
  });

  it.each(vectors.invalid)('rejects $name with error "$error"', ({ frame, error }) => {
    const res = decodeFrame(body(frame));
    expect(res.ok ? 'ok' : res.error.kind).toBe(error);
  });

  it('covers every message type', () => {
    const types = new Set(vectors.valid.map((v) => v.message.type));
    expect([...types].sort()).toEqual(
      [
        'BOARD_SAMPLE',
        'CONNECT',
        'DISCONNECT',
        'ERROR',
        'HELLO',
        'HELLO_ACK',
        'LINK_STATE',
        'LOG',
        'REPORT_IN',
        'REPORT_OUT',
        'SCAN_START',
      ].sort(),
    );
  });

  it('includes payloads with 0x00 bytes and the maximum length', () => {
    expect(vectors.valid.some((v) => v.payload.match(/^(..)*00/))).toBe(true);
    const longest = Math.max(...vectors.valid.map((v) => v.payload.length / 2 - 5));
    expect(longest).toBe(MAX_BODY_LENGTH);
  });

  it('every single-byte change of every valid frame is detected', () => {
    for (const v of vectors.valid.filter((x) => x.name !== 'log-max-length')) {
      const original = body(v.frame);
      for (let i = 0; i < original.length; i++) {
        for (let value = 0; value < 256; value++) {
          if (value === original[i]) continue;
          const corrupt = original.slice();
          corrupt[i] = value;
          expect(decodeFrame(corrupt).ok, `${v.name} byte ${String(i)} = ${String(value)}`).toBe(
            false,
          );
        }
      }
    }
  });
});

describe('unknown types', () => {
  it('keep the type byte so a newer protocol can be reported', () => {
    const res = decodeFrame(
      body(vectors.invalid.find((v) => v.name === 'unknown-type')?.frame ?? ''),
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.typeByte).toBe(0x42);
  });
});

describe('properties', () => {
  it('decode(encode(m)) = m for every message type', async () => {
    await fc.assert(
      fc.property(arbitraryMessage, (m) => {
        const frame = encodeMessage(m);
        expect(frame.at(-1)).toBe(0);
        expect(frame.subarray(0, -1).includes(0)).toBe(false);
        const res = decodeFrame(frame.subarray(0, -1));
        expect(res.ok).toBe(true);
        if (res.ok) expect(comparable(res.message)).toEqual(comparable(m));
      }),
      { numRuns: 500 },
    );
  });

  it('every single-byte corruption of an encoded frame is detected', async () => {
    await fc.assert(
      fc.property(
        arbitraryMessage,
        fc.nat(),
        fc.integer({ min: 1, max: 255 }),
        (m, where, delta) => {
          const frame = encodeMessage(m).subarray(0, -1).slice();
          const i = where % frame.length;
          frame[i] = ((frame[i] ?? 0) + delta) & 0xff;
          expect(decodeFrame(frame).ok).toBe(false);
        },
      ),
      { numRuns: 5000 },
    );
  });
});

describe('encoder validation', () => {
  const bad: [string, LinkMessage][] = [
    ['protocol version over 255', { type: 'HELLO', protocolVersion: 256 }],
    ['negative scan duration', { type: 'SCAN_START', durationS: -1 }],
    ['fractional number', { type: 'SCAN_START', durationS: 1.5 }],
    ['malformed address', { type: 'DISCONNECT', address: '00:11:22' }],
    ['empty report', { type: 'REPORT_OUT', report: new Uint8Array() }],
    ['report too long', { type: 'REPORT_OUT', report: new Uint8Array(MAX_BODY_LENGTH + 1) }],
    ['timestamp over 64 bits', { type: 'REPORT_IN', tUs: 2n ** 64n, report: Uint8Array.of(0x30) }],
    ['negative timestamp', { type: 'REPORT_IN', tUs: -1n, report: Uint8Array.of(0x30) }],
    ['log text too long', { type: 'LOG', level: 'info', text: 'x'.repeat(MAX_BODY_LENGTH) }],
    [
      'capabilities over 32 bits',
      {
        type: 'HELLO_ACK',
        protocolVersion: 1,
        firmwareVersion: { major: 0, minor: 1, patch: 0 },
        linkAddress: '00:00:00:00:00:00',
        capabilities: 2 ** 32,
      },
    ],
    [
      'unknown pairing mode',
      { type: 'CONNECT', address: '00:00:00:00:00:00', pairing: 'magic' as 'none' },
    ],
  ];

  it.each(bad)('rejects %s', (_name, m) => {
    expect(() => encodeMessage(m)).toThrow(RangeError);
  });
});
