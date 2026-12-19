import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BLREC_VERSION,
  decodeBlrec,
  encodeBlrec,
  parseBlrec,
  serializeBlrec,
  type Blrec,
  type BlrecErrorCode,
  type BlrecHeader,
} from './blrec.ts';

const HEADER: BlrecHeader = {
  format: 'blrec',
  version: 1,
  app: { name: 'BalanceLab', version: '0.0.0' },
  transport: 'sim',
  device: { name: 'Nintendo RVL-WBC-01', address: '00:11:22:33:44:55' },
  // Synthetic block: 0, 17, 34 kg points rising for each sensor (PRT-05 layout).
  calibration: '0100020003000400' + '1100120013001400' + '2100220023002400',
  startedAt: '2026-12-19T10:00:00.000Z',
};

const SAMPLE: Blrec = {
  header: HEADER,
  records: [
    { t: 0, dir: 'out', bytes: Uint8Array.of(0x12, 0x04, 0x34) },
    { t: 1_250, dir: 'in', bytes: Uint8Array.of(0x22, 0x00, 0x00, 0x12, 0x00) },
    { t: 11_250, dir: 'in', bytes: Uint8Array.of(0x34, 0x00, 0x08, 0xab, 0xcd) },
  ],
};

function expectError(result: ReturnType<typeof parseBlrec>, code: BlrecErrorCode, line?: number) {
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.code).toBe(code);
  expect(result.error).toBeInstanceOf(Error);
  if (line !== undefined) expect(result.error.line).toBe(line);
}

function textOf(blrec: Blrec): string {
  const s = serializeBlrec(blrec);
  if (!s.ok) throw s.error;
  return s.value;
}

describe('.blrec v1 text format (spec §6.8)', () => {
  it('writes a header line then one {t, dir, hex} line per report', () => {
    const lines = textOf(SAMPLE).trimEnd().split('\n');
    expect(lines).toHaveLength(4);
    expect(JSON.parse(lines[0] ?? '')).toEqual(HEADER);
    expect(JSON.parse(lines[1] ?? '')).toEqual({ t: 0, dir: 'out', hex: '120434' });
    expect(JSON.parse(lines[3] ?? '')).toEqual({ t: 11_250, dir: 'in', hex: '340008abcd' });
    expect(textOf(SAMPLE).endsWith('\n')).toBe(true);
  });

  it('round-trips the sample', () => {
    const parsed = parseBlrec(textOf(SAMPLE));
    expect(parsed).toEqual({ ok: true, value: SAMPLE });
  });

  it('round-trips any valid recording (property)', async () => {
    const record = fc.record({
      dt: fc.integer({ min: 0, max: 100_000 }),
      dir: fc.constantFrom('in' as const, 'out' as const),
      bytes: fc.uint8Array({ minLength: 1, maxLength: 22 }),
    });
    await fc.assert(
      fc.property(fc.array(record, { maxLength: 50 }), (raw) => {
        let t = 0;
        const records = raw.map(({ dt, dir, bytes }) => ({ t: (t += dt), dir, bytes }));
        const blrec: Blrec = { header: HEADER, records };
        expect(parseBlrec(textOf(blrec))).toEqual({ ok: true, value: blrec });
      }),
    );
  });

  it('accepts upper-case hex, CRLF line ends and blank lines', () => {
    const text = `${JSON.stringify(HEADER)}\r\n\r\n{"t":5,"dir":"in","hex":"34AB"}\r\n`;
    const parsed = parseBlrec(text);
    expect(parsed.ok && parsed.value.records).toEqual([
      { t: 5, dir: 'in', bytes: Uint8Array.of(0x34, 0xab) },
    ]);
  });

  it('ignores unknown fields, so v1 files may grow optional fields', () => {
    const header = { ...HEADER, note: 'extra' };
    const text = `${JSON.stringify(header)}\n{"t":1,"dir":"in","hex":"30","x":1}\n`;
    const parsed = parseBlrec(text);
    expect(parsed.ok && parsed.value.header).toEqual(HEADER);
  });

  it('keeps optional device fields out when absent', () => {
    const header: BlrecHeader = { ...HEADER, device: { name: 'sim' }, calibration: null };
    const parsed = parseBlrec(textOf({ header, records: [] }));
    expect(parsed).toEqual({ ok: true, value: { header, records: [] } });
  });
});

describe('.blrec typed errors', () => {
  const header = JSON.stringify(HEADER);

  it('empty input', () => {
    expectError(parseBlrec(''), 'empty');
    expectError(parseBlrec('\n \n'), 'empty');
  });

  it('a first line that is not JSON', () => {
    expectError(parseBlrec('hello\n'), 'not-json', 1);
  });

  it('a JSON file that is not a recording', () => {
    expectError(parseBlrec('{"format":"csv"}\n'), 'not-blrec', 1);
    expectError(parseBlrec('[1,2]\n'), 'not-blrec', 1);
  });

  it('a future version', () => {
    const v2 = JSON.stringify({ ...HEADER, version: BLREC_VERSION + 1 });
    const parsed = parseBlrec(`${v2}\n`);
    expectError(parsed, 'unsupported-version', 1);
    expect(!parsed.ok && parsed.error.message).toMatch(/version 2/);
  });

  it.each([
    ['version is not a number', { version: '1' }],
    ['app is missing', { app: undefined }],
    ['app.version is not a string', { app: { name: 'x', version: 1 } }],
    ['unknown transport', { transport: 'usb' }],
    ['device.name missing', { device: {} }],
    ['device.address not a string', { device: { name: 'x', address: 1 } }],
    ['device.linkFirmware not a string', { device: { name: 'x', linkFirmware: 2 } }],
    ['calibration is not 24 bytes of hex', { calibration: '0102' }],
    ['calibration is not hex', { calibration: 'zz'.repeat(24) }],
    ['startedAt is not a date', { startedAt: 'yesterday' }],
  ])('invalid header: %s', (_name, patch) => {
    expectError(parseBlrec(`${JSON.stringify({ ...HEADER, ...patch })}\n`), 'invalid-header', 1);
  });

  it.each([
    ['not JSON', 'nope', 'not-json'],
    ['not an object', '42', 'invalid-record'],
    ['negative t', '{"t":-1,"dir":"in","hex":"30"}', 'invalid-record'],
    ['fractional t', '{"t":1.5,"dir":"in","hex":"30"}', 'invalid-record'],
    ['unknown dir', '{"t":1,"dir":"up","hex":"30"}', 'invalid-record'],
    ['odd hex', '{"t":1,"dir":"in","hex":"301"}', 'invalid-record'],
    ['empty hex', '{"t":1,"dir":"in","hex":""}', 'invalid-record'],
    ['hex not a string', '{"t":1,"dir":"in","hex":48}', 'invalid-record'],
  ] as const)('invalid record line: %s', (_name, line, code) => {
    expectError(parseBlrec(`${header}\n{"t":0,"dir":"in","hex":"30"}\n${line}\n`), code, 3);
  });

  it('time that goes backwards', () => {
    const text = `${header}\n{"t":10,"dir":"in","hex":"30"}\n{"t":9,"dir":"in","hex":"30"}\n`;
    expectError(parseBlrec(text), 'time-goes-backwards', 3);
  });

  it('serialize refuses what parse would refuse', () => {
    const bad: Blrec = {
      header: HEADER,
      records: [
        { t: 5, dir: 'in', bytes: Uint8Array.of(0x30) },
        { t: 4, dir: 'in', bytes: Uint8Array.of(0x30) },
      ],
    };
    const s = serializeBlrec(bad);
    expect(!s.ok && s.error.code).toBe('time-goes-backwards');
    const empty = serializeBlrec({
      header: HEADER,
      records: [{ t: 0, dir: 'in', bytes: new Uint8Array() }],
    });
    expect(!empty.ok && empty.error.code).toBe('invalid-record');
    const badHeader = serializeBlrec({ header: { ...HEADER, startedAt: 'x' }, records: [] });
    expect(!badHeader.ok && badHeader.error.code).toBe('invalid-header');
  });
});

describe('.blrec bytes and gzip', () => {
  it('round-trips plain UTF-8 bytes', async () => {
    const bytes = await encodeBlrec(SAMPLE);
    expect(bytes.ok).toBe(true);
    if (!bytes.ok) return;
    expect(bytes.value[0]).toBe('{'.charCodeAt(0));
    expect(await decodeBlrec(bytes.value)).toEqual({ ok: true, value: SAMPLE });
  });

  it('round-trips gzip, detected by its magic bytes', async () => {
    const bytes = await encodeBlrec(SAMPLE, { gzip: true });
    expect(bytes.ok).toBe(true);
    if (!bytes.ok) return;
    expect([bytes.value[0], bytes.value[1]]).toEqual([0x1f, 0x8b]);
    expect(await decodeBlrec(bytes.value)).toEqual({ ok: true, value: SAMPLE });
  });

  it('reports a corrupt gzip stream as a typed error', async () => {
    const decoded = await decodeBlrec(Uint8Array.of(0x1f, 0x8b, 0x08, 0x00, 0xde, 0xad));
    expect(!decoded.ok && decoded.error.code).toBe('gzip-failed');
  });

  it('reports invalid UTF-8 as a typed error', async () => {
    const decoded = await decodeBlrec(Uint8Array.of(0xff, 0xfe, 0xfd));
    expect(!decoded.ok && decoded.error.code).toBe('not-utf8');
  });

  it('passes serialization errors through', async () => {
    const encoded = await encodeBlrec({ header: { ...HEADER, version: 2 as 1 }, records: [] });
    expect(!encoded.ok && encoded.error.code).toBe('unsupported-version');
  });
});
