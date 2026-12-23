import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { decodeOutput, encodeOutput, type OutputReport } from './output.ts';

const bytes = (...b: number[]) => Uint8Array.from(b);

function enc(report: OutputReport): number[] {
  const r = encodeOutput(report);
  if (!r.ok) throw r.error;
  return Array.from(r.value);
}

const common = { rumble: false, ackRequest: false };

describe('output report layouts (hand-computed)', () => {
  it('PRT-10: 0x11 drives the single board LED with bit 0x10', () => {
    expect(enc({ type: 'leds', leds: [true, false, false, false], ...common })).toEqual([
      0x11, 0x10,
    ]);
    expect(enc({ type: 'leds', leds: [false, false, false, false], ...common })).toEqual([
      0x11, 0x00,
    ]);
    expect(enc({ type: 'leds', leds: [false, true, true, true], ...common })).toEqual([0x11, 0xe0]);
  });

  it('PRT-22: rumble bit 0x01 and acknowledgement bit 0x02 in the first payload byte', () => {
    expect(
      enc({ type: 'leds', leds: [true, false, false, false], rumble: true, ackRequest: true }),
    ).toEqual([0x11, 0x13]);
    expect(enc({ type: 'status-request', rumble: true, ackRequest: false })).toEqual([0x15, 0x01]);
  });

  it('PRT-23: 0x12 sets the reporting mode, 0x04 = continuous', () => {
    expect(enc({ type: 'reporting-mode', mode: 0x34, continuous: true, ...common })).toEqual([
      0x12, 0x04, 0x34,
    ]);
    expect(enc({ type: 'reporting-mode', mode: 0x32, continuous: false, ...common })).toEqual([
      0x12, 0x00, 0x32,
    ]);
  });

  it('PRT-24: 0x15 requests a status report', () => {
    expect(enc({ type: 'status-request', ...common })).toEqual([0x15, 0x00]);
  });

  it('PRT-25: 0x16 writes up to 16 bytes, 0x04 = control registers, zero-padded', () => {
    const out = enc({
      type: 'write-memory',
      space: 'registers',
      address: 0xa400f0,
      data: bytes(0x55),
      ...common,
    });
    expect(out).toEqual([
      0x16,
      0x04,
      0xa4,
      0x00,
      0xf0,
      0x01,
      0x55,
      ...new Array<number>(15).fill(0),
    ]);
    expect(out).toHaveLength(22);
    const eeprom = enc({
      type: 'write-memory',
      space: 'eeprom',
      address: 0x0016ff,
      data: bytes(1, 2),
      ...common,
    });
    expect(eeprom.slice(0, 8)).toEqual([0x16, 0x00, 0x00, 0x16, 0xff, 0x02, 0x01, 0x02]);
  });

  it('PRT-27: 0x17 reads with a 16-bit big-endian size', () => {
    expect(
      enc({ type: 'read-memory', space: 'registers', address: 0xa40024, size: 24, ...common }),
    ).toEqual([0x17, 0x04, 0xa4, 0x00, 0x24, 0x00, 0x18]);
    expect(
      enc({ type: 'read-memory', space: 'eeprom', address: 0, size: 0x1700, ...common }),
    ).toEqual([0x17, 0x00, 0x00, 0x00, 0x00, 0x17, 0x00]);
  });
});

describe('output report decoding', () => {
  it('PRT-27: bit 0x08 also selects registers; both 0x04 and 0x08 is refused', () => {
    const r = decodeOutput(bytes(0x17, 0x08, 0xa4, 0x00, 0x24, 0x00, 0x18));
    expect(r.ok && r.value).toMatchObject({ type: 'read-memory', space: 'registers' });
    const both = decodeOutput(bytes(0x17, 0x0c, 0xa4, 0x00, 0x24, 0x00, 0x18));
    expect(!both.ok && both.error.code).toBe('invalid-field');
  });

  it('ignores bits the board does not use (lenient, like the device)', () => {
    const r = decodeOutput(bytes(0x11, 0x1c));
    expect(r.ok && r.value).toEqual({ type: 'leds', leds: [true, false, false, false], ...common });
  });

  it.each([
    ['empty', [], 'empty-report'],
    ['unknown ID', [0x18, 0x00], 'unknown-report'],
    ['rumble report 0x10 (no motor, PRT-22)', [0x10, 0x01], 'unknown-report'],
    ['short 0x11', [0x11], 'bad-length'],
    ['short 0x12', [0x12, 0x04], 'bad-length'],
    ['short 0x16', [0x16, 0x04, 0xa4, 0x00, 0xf0, 0x01], 'bad-length'],
    ['long 0x17', [0x17, 0x04, 0xa4, 0x00, 0x24, 0x00, 0x18, 0x00], 'bad-length'],
    [
      'write size 0',
      [0x16, 0x04, 0xa4, 0x00, 0xf0, 0x00, ...new Array<number>(16).fill(0)],
      'invalid-field',
    ],
    [
      'write size 17',
      [0x16, 0x04, 0xa4, 0x00, 0xf0, 0x11, ...new Array<number>(16).fill(0)],
      'invalid-field',
    ],
    ['read size 0', [0x17, 0x04, 0xa4, 0x00, 0x24, 0x00, 0x00], 'invalid-field'],
    ['mode outside 0x30-0x3F', [0x12, 0x04, 0x20], 'invalid-field'],
  ] as const)('refuses %s', (_name, input, code) => {
    const r = decodeOutput(Uint8Array.from(input));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.code).toBe(code);
  });

  it.each([
    ['mode', { type: 'reporting-mode', mode: 0x40, continuous: false, ...common }],
    [
      'address',
      { type: 'read-memory', space: 'registers', address: 0x1000000, size: 1, ...common },
    ],
    [
      'negative address',
      { type: 'read-memory', space: 'registers', address: -1, size: 1, ...common },
    ],
    [
      'read size',
      { type: 'read-memory', space: 'registers', address: 0, size: 0x10000, ...common },
    ],
    [
      'write data',
      { type: 'write-memory', space: 'registers', address: 0, data: new Uint8Array(17), ...common },
    ],
    [
      'empty write',
      { type: 'write-memory', space: 'registers', address: 0, data: new Uint8Array(), ...common },
    ],
  ] as const)('encode refuses an invalid %s', (_name, report) => {
    const r = encodeOutput(report);
    expect(!r.ok && r.error.code).toBe('invalid-field');
  });
});

const flags = { rumble: fc.boolean(), ackRequest: fc.boolean() };
const space = fc.constantFrom('eeprom' as const, 'registers' as const);
const address = fc.integer({ min: 0, max: 0xffffff });
const arbOutputReport: fc.Arbitrary<OutputReport> = fc.oneof(
  fc.record({
    type: fc.constant('leds' as const),
    leds: fc.tuple(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean()),
    ...flags,
  }),
  fc.record({
    type: fc.constant('reporting-mode' as const),
    mode: fc.integer({ min: 0x30, max: 0x3f }),
    continuous: fc.boolean(),
    ...flags,
  }),
  fc.record({ type: fc.constant('status-request' as const), ...flags }),
  fc.record({
    type: fc.constant('write-memory' as const),
    space,
    address,
    data: fc.uint8Array({ minLength: 1, maxLength: 16 }),
    ...flags,
  }),
  fc.record({
    type: fc.constant('read-memory' as const),
    space,
    address,
    size: fc.integer({ min: 1, max: 0xffff }),
    ...flags,
  }),
);

describe('output report properties', () => {
  it('decode(encode(x)) = x for every output report', async () => {
    await fc.assert(
      fc.property(arbOutputReport, (report) => {
        const encoded = encodeOutput(report);
        expect(encoded.ok).toBe(true);
        if (!encoded.ok) return;
        expect(decodeOutput(encoded.value)).toEqual({ ok: true, value: report });
      }),
    );
  });

  it('decoding arbitrary bytes never throws', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 24 }), (raw) => {
        const r = decodeOutput(raw);
        expect(typeof r.ok).toBe('boolean');
      }),
    );
  });
});
