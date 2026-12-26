/**
 * `.blrec` v1 recording format (spec §6.8, docs/protocol/blrec.md, ADR-003).
 *
 * JSON Lines, optionally gzip-compressed. Line 1 is the header; every next
 * line is one raw report `{t, dir, hex}`. Recordings store raw reports, not
 * frames, so a replay exercises the whole stack (spec §9, level 3).
 *
 * Pure functions: parsing and serialising never throw; they return a result
 * carrying a typed `BlrecError`.
 */
import type { TransportKind } from '../contract.ts';
import { TRANSPORT_KINDS } from '../kinds.ts';

export const BLREC_FORMAT = 'blrec';
export const BLREC_VERSION = 1;
/** Length of the calibration block stored in the header: PRT-05, 24 bytes at 0xA40024. */
export const BLREC_CALIBRATION_BYTES = 24;

export interface BlrecHeader {
  format: 'blrec';
  version: 1;
  /** Software that wrote the file. */
  app: { name: string; version: string };
  /** Connection path the reports came through. */
  transport: TransportKind;
  device: { name: string; address?: string; linkFirmware?: string };
  /** Hex of the 24-byte calibration block (PRT-05) as read from the board, or null. */
  calibration: string | null;
  /** ISO 8601 date-time when the recording started. */
  startedAt: string;
  /** Set when the connection was lost during the recording (spec §11, ADR-007). */
  interrupted?: true;
}

export type BlrecDirection = 'in' | 'out';

export interface BlrecRecord {
  /** Timestamp in microseconds; never decreases from one record to the next. */
  t: number;
  /** `in` = board to host (input report), `out` = host to board (output report). */
  dir: BlrecDirection;
  /** Report ID followed by its payload, without the 0xA1/0xA2 header (PRT-21). */
  bytes: Uint8Array;
}

export interface Blrec {
  header: BlrecHeader;
  records: BlrecRecord[];
}

export type BlrecErrorCode =
  | 'empty'
  | 'not-utf8'
  | 'gzip-failed'
  | 'not-json'
  | 'not-blrec'
  | 'unsupported-version'
  | 'invalid-header'
  | 'invalid-record'
  | 'time-goes-backwards';

export class BlrecError extends Error {
  override readonly name = 'BlrecError';
  readonly code: BlrecErrorCode;
  /** 1-based line number in the text, when the error belongs to one line. */
  readonly line: number | undefined;

  constructor(code: BlrecErrorCode, message: string, line?: number) {
    super(line === undefined ? message : `line ${String(line)}: ${message}`);
    this.code = code;
    this.line = line;
  }
}

export type BlrecResult<T> = { ok: true; value: T } | { ok: false; error: BlrecError };

const ok = <T>(value: T): BlrecResult<T> => ({ ok: true, value });
const fail = <T>(code: BlrecErrorCode, message: string, line?: number): BlrecResult<T> => ({
  ok: false,
  error: new BlrecError(code, message, line),
});

const HEX_RE = /^(?:[0-9a-fA-F]{2})+$/;
const KINDS: ReadonlySet<string> = new Set(TRANSPORT_KINDS);

export function bytesToHex(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

/** `hex` must be valid, as in a parsed recording. */
export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Validates a parsed header; returns a clean copy without unknown fields. */
function checkHeader(v: unknown, line: number): BlrecResult<BlrecHeader> {
  if (!isObject(v) || v['format'] !== BLREC_FORMAT) {
    return fail(
      'not-blrec',
      'the first line is not a .blrec header (format must be "blrec")',
      line,
    );
  }
  const version = v['version'];
  if (typeof version !== 'number') return fail('invalid-header', 'version must be a number', line);
  if (version !== BLREC_VERSION) {
    return fail(
      'unsupported-version',
      `version ${String(version)} is not supported; this reader handles version ${String(BLREC_VERSION)}`,
      line,
    );
  }
  const bad = (what: string) => fail<BlrecHeader>('invalid-header', what, line);

  const app = v['app'];
  if (!isObject(app) || typeof app['name'] !== 'string' || typeof app['version'] !== 'string') {
    return bad('app must be {name: string, version: string}');
  }
  const transport = v['transport'];
  if (typeof transport !== 'string' || !KINDS.has(transport)) {
    return bad(`transport must be one of ${[...KINDS].join(', ')}`);
  }
  const device = v['device'];
  if (!isObject(device) || typeof device['name'] !== 'string') {
    return bad('device must be {name: string, address?: string, linkFirmware?: string}');
  }
  const cleanDevice: BlrecHeader['device'] = { name: device['name'] };
  for (const key of ['address', 'linkFirmware'] as const) {
    const value = device[key];
    if (value === undefined) continue;
    if (typeof value !== 'string') return bad(`device.${key} must be a string`);
    cleanDevice[key] = value;
  }
  const calibration = v['calibration'];
  if (
    calibration !== null &&
    (typeof calibration !== 'string' ||
      calibration.length !== BLREC_CALIBRATION_BYTES * 2 ||
      !HEX_RE.test(calibration))
  ) {
    return bad(
      `calibration must be null or ${String(BLREC_CALIBRATION_BYTES)} bytes of hex (PRT-05)`,
    );
  }
  const startedAt = v['startedAt'];
  if (typeof startedAt !== 'string' || Number.isNaN(Date.parse(startedAt))) {
    return bad('startedAt must be an ISO 8601 date-time');
  }
  const interrupted = v['interrupted'];
  if (interrupted !== undefined && typeof interrupted !== 'boolean') {
    return bad('interrupted must be a boolean');
  }
  return ok({
    format: BLREC_FORMAT,
    version: BLREC_VERSION,
    app: { name: app['name'], version: app['version'] },
    transport: transport as TransportKind,
    device: cleanDevice,
    calibration,
    startedAt,
    ...(interrupted === true ? { interrupted } : {}),
  });
}

function checkRecordFields(
  t: unknown,
  dir: unknown,
  byteCount: number,
  line: number | undefined,
): BlrecResult<null> {
  if (typeof t !== 'number' || !Number.isSafeInteger(t) || t < 0) {
    return fail('invalid-record', 't must be a non-negative integer (microseconds)', line);
  }
  if (dir !== 'in' && dir !== 'out')
    return fail('invalid-record', 'dir must be "in" or "out"', line);
  if (byteCount < 1) return fail('invalid-record', 'a report has at least its report ID', line);
  return ok(null);
}

/** Parses the text of a `.blrec` file. */
export function parseBlrec(text: string): BlrecResult<Blrec> {
  const lines = text.split(/\r?\n/);
  let header: BlrecHeader | undefined;
  const records: BlrecRecord[] = [];
  let lastT = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    if (raw.trim() === '') continue;
    const lineNo = i + 1;
    let value: unknown;
    try {
      value = JSON.parse(raw);
    } catch {
      return fail('not-json', 'not valid JSON', lineNo);
    }
    if (header === undefined) {
      const h = checkHeader(value, lineNo);
      if (!h.ok) return h;
      header = h.value;
      continue;
    }
    if (!isObject(value)) return fail('invalid-record', 'a record must be a JSON object', lineNo);
    const hex = value['hex'];
    if (typeof hex !== 'string' || (hex !== '' && !HEX_RE.test(hex))) {
      return fail('invalid-record', 'hex must be an even-length hex string', lineNo);
    }
    const t = value['t'];
    const dir = value['dir'];
    const checked = checkRecordFields(t, dir, hex.length / 2, lineNo);
    if (!checked.ok) return checked;
    const tUs = t as number;
    if (tUs < lastT) {
      return fail(
        'time-goes-backwards',
        `t=${String(tUs)} is before the previous t=${String(lastT)}`,
        lineNo,
      );
    }
    lastT = tUs;
    records.push({ t: tUs, dir: dir as BlrecDirection, bytes: hexToBytes(hex) });
  }

  if (header === undefined) return fail('empty', 'the file has no header line');
  return ok({ header, records });
}

/** Serialises a recording to `.blrec` text, after the same checks the parser makes. */
export function serializeBlrec(blrec: Blrec): BlrecResult<string> {
  const h = checkHeader(blrec.header, 1);
  if (!h.ok) return h;
  const out = [JSON.stringify(h.value)];
  let lastT = 0;
  for (const [i, r] of blrec.records.entries()) {
    const checked = checkRecordFields(r.t, r.dir, r.bytes.length, i + 2);
    if (!checked.ok) return checked;
    if (r.t < lastT) {
      return fail(
        'time-goes-backwards',
        `t=${String(r.t)} is before the previous t=${String(lastT)}`,
        i + 2,
      );
    }
    lastT = r.t;
    out.push(JSON.stringify({ t: r.t, dir: r.dir, hex: bytesToHex(r.bytes) }));
  }
  return ok(`${out.join('\n')}\n`);
}

async function pipe(bytes: Uint8Array, transform: GenericTransformStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Encodes a recording as UTF-8 bytes, gzip-compressed when asked. */
export async function encodeBlrec(
  blrec: Blrec,
  options: { gzip?: boolean } = {},
): Promise<BlrecResult<Uint8Array>> {
  const text = serializeBlrec(blrec);
  if (!text.ok) return text;
  const bytes = new TextEncoder().encode(text.value);
  return ok(options.gzip === true ? await pipe(bytes, new CompressionStream('gzip')) : bytes);
}

/** Decodes `.blrec` bytes; gzip is detected from its magic bytes 0x1F 0x8B. */
export async function decodeBlrec(bytes: Uint8Array): Promise<BlrecResult<Blrec>> {
  let plain = bytes;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    try {
      plain = await pipe(bytes, new DecompressionStream('gzip'));
    } catch {
      return fail('gzip-failed', 'the gzip stream is corrupt or truncated');
    }
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(plain);
  } catch {
    return fail('not-utf8', 'the file is not valid UTF-8');
  }
  return parseBlrec(text);
}
