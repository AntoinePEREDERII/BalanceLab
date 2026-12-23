// Test helpers: the JSON form of a message in vectors.json <-> LinkMessage.
import * as fc from 'fast-check';
import { fromHex, toHex } from './hex.ts';
import {
  LINK_ERROR_CODES,
  LINK_STATES,
  LOG_LEVELS,
  MAX_BODY_LENGTH,
  PAIRING_MODES,
  type LinkMessage,
} from './messages.ts';

type Json = Record<string, unknown>;

/** Converts a vector's JSON message: hex strings become bytes, decimal strings bigint. */
export function messageFromJson(json: Json): LinkMessage {
  const out: Json = { ...json };
  if (typeof json['report'] === 'string') out['report'] = fromHex(json['report']);
  if (typeof json['tUs'] === 'string') out['tUs'] = BigInt(json['tUs']);
  return out as unknown as LinkMessage;
}

/** Comparable form: bytes as hex, bigint as decimal text. */
export function comparable(message: LinkMessage): Json {
  return JSON.parse(
    JSON.stringify(message, (_k, v: unknown) =>
      v instanceof Uint8Array ? toHex(v) : typeof v === 'bigint' ? v.toString() : v,
    ),
  ) as Json;
}

const u8 = fc.integer({ min: 0, max: 255 });
const u16 = fc.integer({ min: 0, max: 0xffff });
const address = fc
  .uint8Array({ minLength: 6, maxLength: 6 })
  .map((b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join(':'));
const u64 = fc.bigInt({ min: 0n, max: 2n ** 64n - 1n });
const report = (max: number) => fc.uint8Array({ minLength: 1, maxLength: max });
const text = (maxBytes: number) =>
  fc
    .string({ unit: 'grapheme', maxLength: 200 })
    .filter((s) => new TextEncoder().encode(s).length <= maxBytes);

/** Every message type, with arbitrary valid fields. */
export const arbitraryMessage: fc.Arbitrary<LinkMessage> = fc.oneof(
  fc.record({ type: fc.constant('HELLO' as const), protocolVersion: u8 }),
  fc.record({
    type: fc.constant('HELLO_ACK' as const),
    protocolVersion: u8,
    firmwareVersion: fc.record({ major: u8, minor: u8, patch: u8 }),
    linkAddress: address,
    capabilities: fc.integer({ min: 0, max: 0xffffffff }),
  }),
  fc.record({ type: fc.constant('SCAN_START' as const), durationS: u8 }),
  fc.record({
    type: fc.constant('CONNECT' as const),
    address,
    pairing: fc.constantFrom(...PAIRING_MODES),
  }),
  fc.record({ type: fc.constant('DISCONNECT' as const), address }),
  fc.record({ type: fc.constant('REPORT_OUT' as const), report: report(MAX_BODY_LENGTH) }),
  fc.record({
    type: fc.constant('REPORT_IN' as const),
    tUs: u64,
    report: report(MAX_BODY_LENGTH - 8),
  }),
  fc.record({
    type: fc.constant('LINK_STATE' as const),
    state: fc.constantFrom(...LINK_STATES),
    address,
    status: u8,
    name: text(248),
  }),
  fc.record({
    type: fc.constant('LOG' as const),
    level: fc.constantFrom(...LOG_LEVELS),
    text: text(1023),
  }),
  fc.record({
    type: fc.constant('ERROR' as const),
    code: fc.constantFrom(...LINK_ERROR_CODES),
    text: text(1023),
  }),
  fc.record({
    type: fc.constant('BOARD_SAMPLE' as const),
    tUs: u64,
    sensors: fc.record({ tr: u16, br: u16, tl: u16, bl: u16 }),
    temperature: u8,
    battery: u8,
  }),
);
