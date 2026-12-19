import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { encodeMessage } from './codec.ts';
import { LinkFrameReader, type DecodeResult } from './reader.ts';
import type { LinkMessage } from './messages.ts';
import { arbitraryMessage, comparable } from './test-support.ts';

const hello: LinkMessage = { type: 'HELLO', protocolVersion: 1 };

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

describe('LinkFrameReader', () => {
  it('accepts the longest valid frame (1034 encoded bytes, docs/link/serial-protocol.md)', () => {
    expect(LinkFrameReader.MAX_FRAME_BYTES).toBe(1034);
    const longest: LinkMessage = { type: 'REPORT_OUT', report: new Uint8Array(1024).fill(0x41) };
    const frame = encodeMessage(longest);
    expect(frame.length - 1).toBe(1034);
    expect(new LinkFrameReader().push(frame).map((x) => x.ok)).toEqual([true]);
  });

  it('yields one message per frame', () => {
    const r = new LinkFrameReader();
    const res = r.push(concat([encodeMessage(hello), encodeMessage(hello)]));
    expect(res.map((x) => x.ok)).toEqual([true, true]);
  });

  it('keeps a partial frame until its delimiter arrives', () => {
    const r = new LinkFrameReader();
    const f = encodeMessage(hello);
    expect(r.push(f.subarray(0, 3))).toEqual([]);
    expect(r.push(f.subarray(3)).length).toBe(1);
  });

  it('ignores empty frames (repeated delimiters)', () => {
    const r = new LinkFrameReader();
    expect(r.push(Uint8Array.of(0, 0, 0))).toEqual([]);
  });

  it('reports garbage before a frame, then resynchronises on the delimiter', () => {
    const r = new LinkFrameReader();
    const res = r.push(concat([Uint8Array.of(0x13, 0x37, 0x00), encodeMessage(hello)]));
    expect(res.map((x) => x.ok)).toEqual([false, true]);
  });

  it('drops an overlong frame and recovers at the next delimiter', () => {
    const r = new LinkFrameReader();
    const junk = new Uint8Array(LinkFrameReader.MAX_FRAME_BYTES + 10).fill(0x41);
    const res = [
      ...r.push(junk),
      ...r.push(Uint8Array.of(0x41, 0x00)),
      ...r.push(encodeMessage(hello)),
    ];
    expect(res.map((x) => (x.ok ? 'ok' : x.error.kind))).toEqual(['too-long', 'ok']);
  });

  it('reset() forgets a partial frame', () => {
    const r = new LinkFrameReader();
    r.push(encodeMessage(hello).subarray(0, 4));
    r.reset();
    expect(r.push(encodeMessage(hello)).map((x) => x.ok)).toEqual([true]);
  });

  it('property: any chunking of a stream gives the same messages', async () => {
    await fc.assert(
      fc.property(
        fc.array(arbitraryMessage, { minLength: 1, maxLength: 8 }),
        fc.array(fc.integer({ min: 1, max: 64 }), { minLength: 1, maxLength: 50 }),
        (messages, cuts) => {
          const stream = concat(messages.map((m) => encodeMessage(m)));
          const r = new LinkFrameReader();
          const out: DecodeResult[] = [];
          let at = 0;
          let k = 0;
          while (at < stream.length) {
            const n = cuts[k++ % cuts.length] ?? 1;
            out.push(...r.push(stream.subarray(at, at + n)));
            at += n;
          }
          expect(out.map((x) => (x.ok ? comparable(x.message) : x.error.kind))).toEqual(
            messages.map((m) => comparable(m)),
          );
        },
      ),
      { numRuns: 200 },
    );
  });
});
