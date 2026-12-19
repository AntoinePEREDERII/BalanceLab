/**
 * Input reports, board → host (docs/protocol/reports.md).
 * Bytes are the report ID then the payload, without the 0xA1 header (PRT-21).
 */
import { err, hex2, ok, type Quad, type Result } from './result.ts';

export const INPUT_STATUS = 0x20; // PRT-26
export const INPUT_READ_DATA = 0x21; // PRT-28
export const INPUT_ACK = 0x22; // PRT-29
export const INPUT_BUTTONS = 0x30; // PRT-30
export const INPUT_BUTTONS_EXT8 = 0x32; // PRT-30
export const INPUT_BUTTONS_EXT19 = 0x34; // PRT-30

/** PRT-11/PRT-31: the board's only button (front power button) reports as A. */
export const BUTTON_A = 0x0008;

/** PRT-28: error nibble values of report 0x21. */
export const READ_ERROR_UNAVAILABLE = 7;
export const READ_ERROR_NO_SUCH_ADDRESS = 8;

interface Buttons {
  /** PRT-31: core buttons, two bytes read big-endian. */
  buttons: number;
  /** Derived: `(buttons & BUTTON_A) !== 0`. */
  a: boolean;
}

export type DataMode = typeof INPUT_BUTTONS_EXT8 | typeof INPUT_BUTTONS_EXT19;

export type InputReport =
  | (Buttons & { type: 'buttons' })
  | (Buttons & {
      type: 'status';
      batteryLow: boolean;
      extensionConnected: boolean;
      speakerEnabled: boolean;
      irEnabled: boolean;
      leds: [boolean, boolean, boolean, boolean];
      /** PRT-26: raw battery byte; PRT-08 holds the board's own battery reading. */
      battery: number;
    })
  | (Buttons & {
      type: 'read-data';
      /** PRT-28: 0 = success; data is empty when error ≠ 0. */
      error: number;
      /** PRT-28: low 16 bits of the address of the first byte. */
      addressLow: number;
      data: Uint8Array;
    })
  | (Buttons & { type: 'ack'; report: number; result: number })
  | (Buttons & { type: 'data'; mode: DataMode; extension: Uint8Array });

/** Board extension payload (PRT-07, PRT-08). */
export interface BoardData {
  /** Raw sensor values, u16 big-endian, order TR, BR, TL, BL (PRT-07). */
  raw: Quad<number>;
  /** PRT-08: byte 8, present when the payload has at least 11 bytes. */
  temperatureRaw?: number;
  /** PRT-08: byte 10, present when the payload has at least 11 bytes. */
  batteryRaw?: number;
}

const LENGTHS: Readonly<Record<number, number>> = {
  [INPUT_STATUS]: 7,
  [INPUT_READ_DATA]: 22,
  [INPUT_ACK]: 5,
  [INPUT_BUTTONS]: 3,
  [INPUT_BUTTONS_EXT8]: 11,
  [INPUT_BUTTONS_EXT19]: 22,
};

const isU8 = (n: number) => Number.isInteger(n) && n >= 0 && n <= 0xff;
const isU16 = (n: number) => Number.isInteger(n) && n >= 0 && n <= 0xffff;

const u16be = (b: Uint8Array, i: number): number => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);

function header(id: number, length: number, buttons: number): Uint8Array {
  const out = new Uint8Array(length);
  out[0] = id;
  out[1] = buttons >> 8;
  out[2] = buttons & 0xff;
  return out;
}

/** Encodes an input report, as the board (or the simulator) sends it. */
export function encodeInput(r: InputReport): Result<Uint8Array> {
  if (!isU16(r.buttons)) return err('invalid-field', 'buttons must fit in 16 bits');
  switch (r.type) {
    case 'buttons':
      return ok(header(INPUT_BUTTONS, 3, r.buttons));
    case 'status': {
      if (!isU8(r.battery)) return err('invalid-field', 'battery must fit in 8 bits');
      const out = header(INPUT_STATUS, 7, r.buttons);
      let lf =
        (r.batteryLow ? 0x01 : 0) |
        (r.extensionConnected ? 0x02 : 0) |
        (r.speakerEnabled ? 0x04 : 0) |
        (r.irEnabled ? 0x08 : 0);
      r.leds.forEach((on, i) => {
        if (on) lf |= 0x10 << i;
      });
      out[3] = lf;
      out[6] = r.battery;
      return ok(out);
    }
    case 'read-data': {
      if (!Number.isInteger(r.error) || r.error < 0 || r.error > 15) {
        return err('invalid-field', 'error must fit in 4 bits');
      }
      if (!isU16(r.addressLow)) return err('invalid-field', 'addressLow must fit in 16 bits');
      if (r.error === 0 && (r.data.length < 1 || r.data.length > 16)) {
        return err('invalid-field', 'a successful read carries 1 to 16 bytes (PRT-28)');
      }
      if (r.error !== 0 && r.data.length !== 0) {
        return err('invalid-field', 'a failed read carries no data (PRT-28)');
      }
      const out = header(INPUT_READ_DATA, 22, r.buttons);
      const size = r.error === 0 ? r.data.length : 1;
      out[3] = ((size - 1) << 4) | r.error;
      out[4] = r.addressLow >> 8;
      out[5] = r.addressLow & 0xff;
      out.set(r.data, 6);
      return ok(out);
    }
    case 'ack': {
      if (!isU8(r.report) || !isU8(r.result))
        return err('invalid-field', 'report and result are bytes');
      const out = header(INPUT_ACK, 5, r.buttons);
      out[3] = r.report;
      out[4] = r.result;
      return ok(out);
    }
    case 'data': {
      const length = LENGTHS[r.mode];
      if (length === undefined || r.extension.length !== length - 3) {
        return err(
          'invalid-field',
          `mode ${hex2(r.mode)} needs ${String((length ?? 3) - 3)} extension bytes`,
        );
      }
      const out = header(r.mode, length, r.buttons);
      out.set(r.extension, 3);
      return ok(out);
    }
  }
}

/**
 * Decodes an input report. Lengths are checked exactly; report IDs other than
 * 0x20, 0x21, 0x22, 0x30, 0x32 and 0x34 give `unknown-report`.
 */
export function decodeInput(bytes: Uint8Array): Result<InputReport> {
  const id = bytes[0];
  if (id === undefined) return err('empty-report', 'empty report');
  const expected = LENGTHS[id];
  if (expected === undefined)
    return err('unknown-report', `input report ${hex2(id)} is not handled`);
  if (bytes.length !== expected) {
    return err(
      'bad-length',
      `report ${hex2(id)} has ${String(bytes.length)} bytes, expected ${String(expected)}`,
    );
  }
  const buttons = u16be(bytes, 1);
  const common: Buttons = { buttons, a: (buttons & BUTTON_A) !== 0 };
  switch (id) {
    case INPUT_STATUS: {
      const lf = bytes[3] ?? 0;
      return ok({
        type: 'status',
        ...common,
        batteryLow: (lf & 0x01) !== 0,
        extensionConnected: (lf & 0x02) !== 0,
        speakerEnabled: (lf & 0x04) !== 0,
        irEnabled: (lf & 0x08) !== 0,
        leds: [(lf & 0x10) !== 0, (lf & 0x20) !== 0, (lf & 0x40) !== 0, (lf & 0x80) !== 0],
        battery: bytes[6] ?? 0,
      });
    }
    case INPUT_READ_DATA: {
      const se = bytes[3] ?? 0;
      const error = se & 0x0f;
      const size = (se >> 4) + 1;
      return ok({
        type: 'read-data',
        ...common,
        error,
        addressLow: u16be(bytes, 4),
        data: error === 0 ? bytes.slice(6, 6 + size) : new Uint8Array(),
      });
    }
    case INPUT_ACK:
      return ok({ type: 'ack', ...common, report: bytes[3] ?? 0, result: bytes[4] ?? 0 });
    case INPUT_BUTTONS:
      return ok({ type: 'buttons', ...common });
    default:
      // 0x32 or 0x34: the IDs left in LENGTHS.
      return ok({ type: 'data', mode: id as DataMode, ...common, extension: bytes.slice(3) });
  }
}

/** Decodes the board's extension payload (PRT-07, PRT-08). */
export function decodeBoardData(ext: Uint8Array): Result<BoardData> {
  if (ext.length < 8) {
    return err('bad-length', `board data needs 8 bytes, got ${String(ext.length)} (PRT-07)`);
  }
  const raw: Quad<number> = [u16be(ext, 0), u16be(ext, 2), u16be(ext, 4), u16be(ext, 6)];
  if (ext.length < 11) return ok({ raw });
  return ok({ raw, temperatureRaw: ext[8] ?? 0, batteryRaw: ext[10] ?? 0 });
}

/** Encodes the board's extension payload as 11 bytes (PRT-07, PRT-08). */
export function encodeBoardData(d: BoardData): Result<Uint8Array> {
  if (!d.raw.every(isU16)) return err('invalid-field', 'sensor values must fit in 16 bits');
  const t = d.temperatureRaw ?? 0;
  const b = d.batteryRaw ?? 0;
  if (!isU8(t) || !isU8(b)) return err('invalid-field', 'temperature and battery are bytes');
  const out = new Uint8Array(11);
  d.raw.forEach((v, i) => {
    out[i * 2] = v >> 8;
    out[i * 2 + 1] = v & 0xff;
  });
  out[8] = t;
  out[10] = b;
  return ok(out);
}
