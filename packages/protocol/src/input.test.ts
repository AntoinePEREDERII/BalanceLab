import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BUTTON_A,
  decodeBoardData,
  decodeInput,
  encodeBoardData,
  encodeInput,
  READ_ERROR_NO_SUCH_ADDRESS,
  READ_ERROR_UNAVAILABLE,
  type InputReport,
} from './input.ts';

const ok = <T>(r: { ok: true; value: T } | { ok: false; error: Error }): T => {
  if (!r.ok) throw r.error;
  return r.value;
};

describe('input report layouts (hand-computed)', () => {
  it('PRT-31/PRT-11: buttons are two bytes, read big-endian; A = 0x0008', () => {
    const r = ok(decodeInput(Uint8Array.of(0x30, 0x00, 0x08)));
    expect(r).toEqual({ type: 'buttons', buttons: 0x0008, a: true });
    expect(BUTTON_A).toBe(0x0008);
    const notA = ok(decodeInput(Uint8Array.of(0x30, 0x08, 0x00)));
    expect(notA).toMatchObject({ buttons: 0x0800, a: false });
  });

  it('PRT-26: 0x20 status — flags, LEDs and battery', () => {
    const r = ok(decodeInput(Uint8Array.of(0x20, 0x00, 0x08, 0x13, 0x00, 0x00, 0xc0)));
    expect(r).toEqual({
      type: 'status',
      buttons: 0x0008,
      a: true,
      batteryLow: true,
      extensionConnected: true,
      speakerEnabled: false,
      irEnabled: false,
      leds: [true, false, false, false],
      battery: 0xc0,
    });
  });

  it('PRT-28: 0x21 read data — size, error, address, data', () => {
    const data = [0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08];
    const raw = [0x21, 0x00, 0x00, 0x70, 0x00, 0x34, ...data, ...new Array<number>(8).fill(0)];
    expect(ok(decodeInput(Uint8Array.from(raw)))).toEqual({
      type: 'read-data',
      buttons: 0,
      a: false,
      error: 0,
      addressLow: 0x0034,
      data: Uint8Array.from(data),
    });
  });

  it('PRT-28: error codes 7 and 8 carry no data', () => {
    const raw = [0x21, 0x00, 0x00, 0xf8, 0x17, 0x00, ...new Array<number>(16).fill(0)];
    const r = ok(decodeInput(Uint8Array.from(raw)));
    expect(r).toMatchObject({
      type: 'read-data',
      error: READ_ERROR_NO_SUCH_ADDRESS,
      addressLow: 0x1700,
    });
    expect(r.type === 'read-data' && r.data.length).toBe(0);
    expect(READ_ERROR_UNAVAILABLE).toBe(7);
  });

  it('PRT-29: 0x22 acknowledge', () => {
    expect(ok(decodeInput(Uint8Array.of(0x22, 0x00, 0x00, 0x16, 0x00)))).toEqual({
      type: 'ack',
      buttons: 0,
      a: false,
      report: 0x16,
      result: 0,
    });
  });

  it('PRT-30: 0x32 carries 8 extension bytes, 0x34 carries 19', () => {
    const r32 = ok(decodeInput(Uint8Array.of(0x32, 0x00, 0x00, 1, 2, 3, 4, 5, 6, 7, 8)));
    expect(r32).toMatchObject({ type: 'data', mode: 0x32 });
    expect(r32.type === 'data' && Array.from(r32.extension)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const r34 = ok(
      decodeInput(Uint8Array.from([0x34, 0x00, 0x08, ...new Array<number>(19).fill(9)])),
    );
    expect(r34).toMatchObject({ type: 'data', mode: 0x34, a: true });
    expect(r34.type === 'data' && r34.extension.length).toBe(19);
  });

  it('PRT-07/PRT-08: board data — TR, BR, TL, BL big-endian, temperature byte 8, battery byte 10', () => {
    const ext = Uint8Array.of(
      0x12,
      0x34,
      0x00,
      0x01,
      0xff,
      0xff,
      0x80,
      0x00,
      0x1a,
      0x00,
      0x82,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
    );
    expect(decodeBoardData(ext)).toEqual({
      ok: true,
      value: { raw: [0x1234, 0x0001, 0xffff, 0x8000], temperatureRaw: 0x1a, batteryRaw: 0x82 },
    });
    expect(decodeBoardData(ext.slice(0, 8))).toEqual({
      ok: true,
      value: { raw: [0x1234, 0x0001, 0xffff, 0x8000] },
    });
    const short = decodeBoardData(ext.slice(0, 7));
    expect(!short.ok && short.error.code).toBe('bad-length');
  });
});

describe('input report errors', () => {
  it.each([
    ['empty', [], 'empty-report'],
    ['unknown ID', [0x40, 0, 0], 'unknown-report'],
    ['unsupported data mode 0x31', [0x31, 0, 0, 0, 0, 0], 'unknown-report'],
    ['short status', [0x20, 0, 0, 0, 0, 0], 'bad-length'],
    ['short read data', [0x21, 0, 0, 0xf0, 0, 0], 'bad-length'],
    ['short ack', [0x22, 0, 0, 0x16], 'bad-length'],
    ['short 0x34', [0x34, 0, 0, 1, 2, 3], 'bad-length'],
  ] as const)('refuses %s', (_name, input, code) => {
    const r = decodeInput(Uint8Array.from(input));
    expect(!r.ok && r.error.code).toBe(code);
  });

  it('encode refuses out-of-range fields', () => {
    const bad: InputReport[] = [
      { type: 'buttons', buttons: 0x10000, a: false },
      { type: 'ack', buttons: 0, a: false, report: 256, result: 0 },
      {
        type: 'read-data',
        buttons: 0,
        a: false,
        error: 0,
        addressLow: 0,
        data: new Uint8Array(17),
      },
      { type: 'read-data', buttons: 0, a: false, error: 0, addressLow: 0, data: new Uint8Array() },
      { type: 'read-data', buttons: 0, a: false, error: 16, addressLow: 0, data: new Uint8Array() },
      { type: 'read-data', buttons: 0, a: false, error: 8, addressLow: 0, data: new Uint8Array(1) },
      {
        type: 'read-data',
        buttons: 0,
        a: false,
        error: 0,
        addressLow: 0x10000,
        data: new Uint8Array(1),
      },
      { type: 'data', mode: 0x32, buttons: 0, a: false, extension: new Uint8Array(19) },
      {
        type: 'status',
        buttons: 0,
        a: false,
        batteryLow: false,
        extensionConnected: true,
        speakerEnabled: false,
        irEnabled: false,
        leds: [false, false, false, false],
        battery: 300,
      },
    ];
    for (const report of bad) {
      const r = encodeInput(report);
      expect(!r.ok && r.error.code, JSON.stringify(report.type)).toBe('invalid-field');
    }
    const quad = encodeBoardData({ raw: [0, 0, 0, 0x10000] });
    expect(!quad.ok && quad.error.code).toBe('invalid-field');
  });
});

const u16 = fc.integer({ min: 0, max: 0xffff });
const u8 = fc.integer({ min: 0, max: 0xff });
const withButtons = <T extends object>(arb: fc.Arbitrary<T>) =>
  fc.tuple(arb, u16).map(([r, buttons]) => ({ ...r, buttons, a: (buttons & BUTTON_A) !== 0 }));
const arbInput: fc.Arbitrary<InputReport> = fc.oneof(
  withButtons(fc.record({ type: fc.constant('buttons' as const) })),
  withButtons(
    fc.record({
      type: fc.constant('status' as const),
      batteryLow: fc.boolean(),
      extensionConnected: fc.boolean(),
      speakerEnabled: fc.boolean(),
      irEnabled: fc.boolean(),
      leds: fc.tuple(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean()),
      battery: u8,
    }),
  ),
  withButtons(
    fc.oneof(
      fc.record({
        type: fc.constant('read-data' as const),
        error: fc.constant(0),
        addressLow: u16,
        data: fc.uint8Array({ minLength: 1, maxLength: 16 }),
      }),
      fc.record({
        type: fc.constant('read-data' as const),
        error: fc.integer({ min: 1, max: 15 }),
        addressLow: u16,
        data: fc.constant(new Uint8Array()),
      }),
    ),
  ),
  withButtons(fc.record({ type: fc.constant('ack' as const), report: u8, result: u8 })),
  withButtons(
    fc.record({
      type: fc.constant('data' as const),
      mode: fc.constant(0x32 as const),
      extension: fc.uint8Array({ minLength: 8, maxLength: 8 }),
    }),
  ),
  withButtons(
    fc.record({
      type: fc.constant('data' as const),
      mode: fc.constant(0x34 as const),
      extension: fc.uint8Array({ minLength: 19, maxLength: 19 }),
    }),
  ),
);

describe('input report properties', () => {
  it('decode(encode(x)) = x for every input report', async () => {
    await fc.assert(
      fc.property(arbInput, (report) => {
        const bytes = encodeInput(report);
        expect(bytes.ok).toBe(true);
        if (bytes.ok) expect(decodeInput(bytes.value)).toEqual({ ok: true, value: report });
      }),
    );
  });

  it('board data round-trips', async () => {
    await fc.assert(
      fc.property(fc.tuple(u16, u16, u16, u16), u8, u8, (raw, temperatureRaw, batteryRaw) => {
        const data = { raw, temperatureRaw, batteryRaw };
        const ext = encodeBoardData(data);
        expect(ext.ok && ext.value.length).toBe(11);
        if (ext.ok) expect(decodeBoardData(ext.value)).toEqual({ ok: true, value: data });
      }),
    );
  });

  it('decoding arbitrary bytes never throws', async () => {
    await fc.assert(
      fc.property(fc.uint8Array({ maxLength: 24 }), (raw) => {
        expect(typeof decodeInput(raw).ok).toBe('boolean');
      }),
    );
  });
});
