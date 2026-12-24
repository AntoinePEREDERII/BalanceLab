import { cobsDecode, cobsEncode } from './cobs.ts';
import { crc16CcittFalse } from './crc16.ts';
import { formatAddress, parseAddress } from './hex.ts';
import {
  LINK_ERROR_CODES,
  LINK_STATES,
  LOG_LEVELS,
  MAX_BODY_LENGTH,
  MESSAGE_TYPES,
  PAIRING_MODES,
  type LinkMessage,
  type MessageTypeName,
} from './messages.ts';

/** Why a frame was rejected, in the order the checks run. */
export type DecodeErrorKind =
  'cobs' | 'too-short' | 'too-long' | 'length' | 'crc' | 'unknown-type' | 'body';

export interface DecodeError {
  kind: DecodeErrorKind;
  detail: string;
  /** The type byte, when the frame got far enough to have one. */
  typeByte?: number;
}

export type DecodeResult = { ok: true; message: LinkMessage } | { ok: false; error: DecodeError };

/** type (1) + length (2) + CRC (2). */
const OVERHEAD = 5;

const TYPE_BY_BYTE = new Map<number, MessageTypeName>(
  Object.entries(MESSAGE_TYPES).map(([name, byte]) => [byte, name as MessageTypeName]),
);

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: true });

// ---------------------------------------------------------------- encoding

function checkInt(value: number, max: number, what: string): number {
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw new RangeError(`${what} must be an integer in 0..${String(max)}, got ${String(value)}`);
  }
  return value;
}

function checkU64(value: bigint, what: string): bigint {
  if (value < 0n || value >= 1n << 64n) throw new RangeError(`${what} must fit in 64 bits`);
  return value;
}

function indexOf<T>(list: readonly T[], value: T, what: string): number {
  const i = list.indexOf(value);
  if (i < 0) throw new RangeError(`unknown ${what}: ${String(value)}`);
  return i;
}

class Writer {
  private readonly parts: number[] = [];
  u8(v: number, what: string): this {
    this.parts.push(checkInt(v, 0xff, what));
    return this;
  }
  u16(v: number, what: string): this {
    checkInt(v, 0xffff, what);
    this.parts.push(v & 0xff, v >>> 8);
    return this;
  }
  u32(v: number, what: string): this {
    checkInt(v, 0xffffffff, what);
    for (let i = 0; i < 4; i++) this.parts.push((v >>> (8 * i)) & 0xff);
    return this;
  }
  u64(v: bigint, what: string): this {
    checkU64(v, what);
    for (let i = 0n; i < 8n; i++) this.parts.push(Number((v >> (8n * i)) & 0xffn));
    return this;
  }
  bytes(b: Uint8Array): this {
    for (const x of b) this.parts.push(x);
    return this;
  }
  address(a: string): this {
    return this.bytes(parseAddress(a));
  }
  text(s: string): this {
    return this.bytes(utf8Encoder.encode(s));
  }
  done(): Uint8Array {
    return Uint8Array.from(this.parts);
  }
}

function encodeBody(m: LinkMessage): Uint8Array {
  const w = new Writer();
  switch (m.type) {
    case 'HELLO':
      return w.u8(m.protocolVersion, 'protocolVersion').done();
    case 'HELLO_ACK':
      return w
        .u8(m.protocolVersion, 'protocolVersion')
        .u8(m.firmwareVersion.major, 'firmware major')
        .u8(m.firmwareVersion.minor, 'firmware minor')
        .u8(m.firmwareVersion.patch, 'firmware patch')
        .address(m.linkAddress)
        .u32(m.capabilities, 'capabilities')
        .done();
    case 'SCAN_START':
      return w.u8(m.durationS, 'durationS').done();
    case 'CONNECT':
      return w
        .address(m.address)
        .u8(indexOf(PAIRING_MODES, m.pairing, 'pairing mode'), 'pairing')
        .done();
    case 'DISCONNECT':
      return w.address(m.address).done();
    case 'REPORT_OUT':
      if (m.report.length === 0) throw new RangeError('a report needs at least its report ID');
      return w.bytes(m.report).done();
    case 'REPORT_IN':
      if (m.report.length === 0) throw new RangeError('a report needs at least its report ID');
      return w.u64(m.tUs, 'tUs').bytes(m.report).done();
    case 'LINK_STATE':
      return w
        .u8(indexOf(LINK_STATES, m.state, 'link state'), 'state')
        .address(m.address)
        .u8(m.status, 'status')
        .text(m.name)
        .done();
    case 'LOG':
      return w
        .u8(indexOf(LOG_LEVELS, m.level, 'log level'), 'level')
        .text(m.text)
        .done();
    case 'ERROR':
      return w
        .u8(indexOf(LINK_ERROR_CODES, m.code, 'error code') + 1, 'code')
        .text(m.text)
        .done();
    case 'BOARD_SAMPLE':
      return w
        .u64(m.tUs, 'tUs')
        .u16(m.sensors.tr, 'sensor tr')
        .u16(m.sensors.br, 'sensor br')
        .u16(m.sensors.tl, 'sensor tl')
        .u16(m.sensors.bl, 'sensor bl')
        .u8(m.temperature, 'temperature')
        .u8(m.battery, 'battery')
        .done();
  }
}

/**
 * Encodes a message as one complete frame: COBS([type][len u16 LE][body][crc16 LE]) + 0x00.
 * Throws RangeError when a field is out of range or the body is too long.
 */
export function encodeMessage(m: LinkMessage): Uint8Array {
  const body = encodeBody(m);
  if (body.length > MAX_BODY_LENGTH) {
    throw new RangeError(`body of ${String(body.length)} bytes exceeds ${String(MAX_BODY_LENGTH)}`);
  }
  const payload = new Uint8Array(OVERHEAD + body.length);
  payload[0] = MESSAGE_TYPES[m.type];
  payload[1] = body.length & 0xff;
  payload[2] = body.length >>> 8;
  payload.set(body, 3);
  const crc = crc16CcittFalse(payload.subarray(0, 3 + body.length));
  payload[3 + body.length] = crc & 0xff;
  payload[4 + body.length] = crc >>> 8;
  const encoded = cobsEncode(payload);
  const frame = new Uint8Array(encoded.length + 1);
  frame.set(encoded);
  return frame;
}

// ---------------------------------------------------------------- decoding

class BodyError extends Error {}

class Reader {
  private at = 0;
  // A plain field, not a parameter property: Node runs this file with type stripping,
  // which accepts only erasable syntax (#77).
  private readonly b: Uint8Array;
  constructor(b: Uint8Array) {
    this.b = b;
  }
  private need(n: number): void {
    if (this.at + n > this.b.length)
      throw new BodyError(`body too short at byte ${String(this.at)}`);
  }
  u8(): number {
    this.need(1);
    return this.b[this.at++] ?? 0;
  }
  u16(): number {
    this.need(2);
    const v = (this.b[this.at] ?? 0) | ((this.b[this.at + 1] ?? 0) << 8);
    this.at += 2;
    return v;
  }
  u32(): number {
    this.need(4);
    let v = 0;
    for (let i = 3; i >= 0; i--) v = v * 256 + (this.b[this.at + i] ?? 0);
    this.at += 4;
    return v;
  }
  u64(): bigint {
    this.need(8);
    let v = 0n;
    for (let i = 7; i >= 0; i--) v = (v << 8n) | BigInt(this.b[this.at + i] ?? 0);
    this.at += 8;
    return v;
  }
  address(): string {
    this.need(6);
    const a = formatAddress(this.b.subarray(this.at, this.at + 6));
    this.at += 6;
    return a;
  }
  /** The rest of the body, at least `min` bytes. */
  rest(min = 0): Uint8Array {
    if (this.b.length - this.at < min)
      throw new BodyError(`expected at least ${String(min)} more bytes`);
    const r = this.b.slice(this.at);
    this.at = this.b.length;
    return r;
  }
  text(): string {
    try {
      return utf8Decoder.decode(this.rest());
    } catch {
      throw new BodyError('text is not valid UTF-8');
    }
  }
  end(): void {
    if (this.at !== this.b.length)
      throw new BodyError(`${String(this.b.length - this.at)} unexpected trailing bytes`);
  }
}

function pick<T>(list: readonly T[], i: number, what: string): T {
  const v = list[i];
  if (v === undefined) throw new BodyError(`unknown ${what} ${String(i)}`);
  return v;
}

function decodeBody(type: MessageTypeName, body: Uint8Array): LinkMessage {
  const r = new Reader(body);
  let m: LinkMessage;
  switch (type) {
    case 'HELLO':
      m = { type, protocolVersion: r.u8() };
      break;
    case 'HELLO_ACK':
      m = {
        type,
        protocolVersion: r.u8(),
        firmwareVersion: { major: r.u8(), minor: r.u8(), patch: r.u8() },
        linkAddress: r.address(),
        capabilities: r.u32(),
      };
      break;
    case 'SCAN_START':
      m = { type, durationS: r.u8() };
      break;
    case 'CONNECT':
      m = { type, address: r.address(), pairing: pick(PAIRING_MODES, r.u8(), 'pairing mode') };
      break;
    case 'DISCONNECT':
      m = { type, address: r.address() };
      break;
    case 'REPORT_OUT':
      m = { type, report: r.rest(1) };
      break;
    case 'REPORT_IN':
      m = { type, tUs: r.u64(), report: r.rest(1) };
      break;
    case 'LINK_STATE':
      m = {
        type,
        state: pick(LINK_STATES, r.u8(), 'link state'),
        address: r.address(),
        status: r.u8(),
        name: r.text(),
      };
      break;
    case 'LOG':
      m = { type, level: pick(LOG_LEVELS, r.u8(), 'log level'), text: r.text() };
      break;
    case 'ERROR':
      m = { type, code: pick(LINK_ERROR_CODES, r.u8() - 1, 'error code'), text: r.text() };
      break;
    case 'BOARD_SAMPLE':
      m = {
        type,
        tUs: r.u64(),
        sensors: { tr: r.u16(), br: r.u16(), tl: r.u16(), bl: r.u16() },
        temperature: r.u8(),
        battery: r.u8(),
      };
      break;
  }
  r.end();
  return m;
}

const fail = (kind: DecodeErrorKind, detail: string, typeByte?: number): DecodeResult => ({
  ok: false,
  error: typeByte === undefined ? { kind, detail } : { kind, detail, typeByte },
});

/**
 * Decodes one frame given without its 0x00 delimiter. Never throws.
 * Checks, in order: COBS, minimum size, maximum body length, length field, CRC,
 * known type, body layout.
 */
export function decodeFrame(encoded: Uint8Array): DecodeResult {
  const cobs = cobsDecode(encoded);
  if (!cobs.ok) return fail('cobs', cobs.reason);
  const p = cobs.data;
  if (p.length < OVERHEAD)
    return fail('too-short', `${String(p.length)} bytes, need at least ${String(OVERHEAD)}`);
  const typeByte = p[0] ?? 0;
  const len = (p[1] ?? 0) | ((p[2] ?? 0) << 8);
  if (len > MAX_BODY_LENGTH)
    return fail('too-long', `body length ${String(len)} > ${String(MAX_BODY_LENGTH)}`, typeByte);
  if (p.length !== OVERHEAD + len) {
    return fail(
      'length',
      `length field ${String(len)}, frame carries ${String(p.length - OVERHEAD)}`,
      typeByte,
    );
  }
  const crc = (p[3 + len] ?? 0) | ((p[4 + len] ?? 0) << 8);
  const expected = crc16CcittFalse(p.subarray(0, 3 + len));
  if (crc !== expected)
    return fail('crc', `crc ${crc.toString(16)} != ${expected.toString(16)}`, typeByte);
  const type = TYPE_BY_BYTE.get(typeByte);
  if (type === undefined) return fail('unknown-type', `type 0x${typeByte.toString(16)}`, typeByte);
  try {
    return { ok: true, message: decodeBody(type, p.subarray(3, 3 + len)) };
  } catch (e) {
    if (e instanceof BodyError) return fail('body', `${type}: ${e.message}`, typeByte);
    throw e;
  }
}
