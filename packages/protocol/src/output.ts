/**
 * Output reports, host → board (docs/protocol/reports.md).
 * Bytes are the report ID then the payload, without the 0xA2 header (PRT-21).
 */
import { err, hex2, ok, type Result } from './result.ts';

export const OUTPUT_LEDS = 0x11; // PRT-10
export const OUTPUT_REPORTING_MODE = 0x12; // PRT-23
export const OUTPUT_STATUS_REQUEST = 0x15; // PRT-24
export const OUTPUT_WRITE_MEMORY = 0x16; // PRT-25
export const OUTPUT_READ_MEMORY = 0x17; // PRT-27

/** PRT-22: bits of the first payload byte shared by every output report. */
export const FLAG_RUMBLE = 0x01;
export const FLAG_ACK_REQUEST = 0x02;
/** PRT-22/23/25/27: continuous reporting in 0x12; control-register space in 0x16/0x17. */
export const FLAG_ENABLE_OR_REGISTERS = 0x04;
/** PRT-27: also selects registers; setting both 0x04 and 0x08 gives errors. */
const FLAG_REGISTERS_ALT = 0x08;

export type MemorySpace = 'eeprom' | 'registers';

interface Common {
  /** PRT-22: the board has no rumble motor; the driver always sends false. */
  rumble: boolean;
  /** PRT-22/29: ask for an acknowledgement report 0x22. */
  ackRequest: boolean;
}

export type OutputReport =
  | (Common & { type: 'leds'; leds: [boolean, boolean, boolean, boolean] })
  | (Common & { type: 'reporting-mode'; mode: number; continuous: boolean })
  | (Common & { type: 'status-request' })
  | (Common & { type: 'write-memory'; space: MemorySpace; address: number; data: Uint8Array })
  | (Common & { type: 'read-memory'; space: MemorySpace; address: number; size: number });

const LENGTHS: Readonly<Record<number, number>> = {
  [OUTPUT_LEDS]: 2,
  [OUTPUT_REPORTING_MODE]: 3,
  [OUTPUT_STATUS_REQUEST]: 2,
  [OUTPUT_WRITE_MEMORY]: 22,
  [OUTPUT_READ_MEMORY]: 7,
};

const isMode = (mode: number) => Number.isInteger(mode) && mode >= 0x30 && mode <= 0x3f;
const isAddress = (a: number) => Number.isInteger(a) && a >= 0 && a <= 0xffffff;
const isReadSize = (s: number) => Number.isInteger(s) && s >= 1 && s <= 0xffff;

function flags(r: Common): number {
  return (r.rumble ? FLAG_RUMBLE : 0) | (r.ackRequest ? FLAG_ACK_REQUEST : 0);
}

function putAddress(out: Uint8Array, address: number): void {
  out[2] = (address >> 16) & 0xff;
  out[3] = (address >> 8) & 0xff;
  out[4] = address & 0xff;
}

/** Encodes an output report; invalid fields give an `invalid-field` error. */
export function encodeOutput(r: OutputReport): Result<Uint8Array> {
  switch (r.type) {
    case 'leds': {
      let ll = flags(r);
      r.leds.forEach((on, i) => {
        if (on) ll |= 0x10 << i; // PRT-10: LED 1 = 0x10 … LED 4 = 0x80
      });
      return ok(Uint8Array.of(OUTPUT_LEDS, ll));
    }
    case 'reporting-mode':
      if (!isMode(r.mode)) return err('invalid-field', `mode ${hex2(r.mode)} is outside 0x30-0x3F`);
      return ok(
        Uint8Array.of(
          OUTPUT_REPORTING_MODE,
          flags(r) | (r.continuous ? FLAG_ENABLE_OR_REGISTERS : 0),
          r.mode,
        ),
      );
    case 'status-request':
      return ok(Uint8Array.of(OUTPUT_STATUS_REQUEST, flags(r)));
    case 'write-memory': {
      if (!isAddress(r.address)) return err('invalid-field', 'address must fit in 24 bits');
      if (r.data.length < 1 || r.data.length > 16) {
        return err('invalid-field', 'a write carries 1 to 16 bytes (PRT-25)');
      }
      const out = new Uint8Array(22);
      out[0] = OUTPUT_WRITE_MEMORY;
      out[1] = flags(r) | (r.space === 'registers' ? FLAG_ENABLE_OR_REGISTERS : 0);
      putAddress(out, r.address);
      out[5] = r.data.length;
      out.set(r.data, 6);
      return ok(out);
    }
    case 'read-memory': {
      if (!isAddress(r.address)) return err('invalid-field', 'address must fit in 24 bits');
      if (!isReadSize(r.size))
        return err('invalid-field', 'a read asks for 1 to 65535 bytes (PRT-27)');
      const out = new Uint8Array(7);
      out[0] = OUTPUT_READ_MEMORY;
      out[1] = flags(r) | (r.space === 'registers' ? FLAG_ENABLE_OR_REGISTERS : 0);
      putAddress(out, r.address);
      out[5] = r.size >> 8;
      out[6] = r.size & 0xff;
      return ok(out);
    }
  }
}

function spaceOf(b: number): Result<MemorySpace> {
  const a = (b & FLAG_ENABLE_OR_REGISTERS) !== 0;
  const c = (b & FLAG_REGISTERS_ALT) !== 0;
  if (a && c) return err('invalid-field', 'bits 0x04 and 0x08 both set (PRT-27)');
  return ok(a || c ? 'registers' : 'eeprom');
}

/**
 * Decodes an output report, as the board would read it. Bits the board does
 * not use are ignored; lengths and value ranges are checked.
 */
export function decodeOutput(bytes: Uint8Array): Result<OutputReport> {
  const id = bytes[0];
  if (id === undefined) return err('empty-report', 'empty report');
  const expected = LENGTHS[id];
  if (expected === undefined)
    return err('unknown-report', `output report ${hex2(id)} is not handled`);
  if (bytes.length !== expected) {
    return err(
      'bad-length',
      `report ${hex2(id)} has ${String(bytes.length)} bytes, expected ${String(expected)}`,
    );
  }
  const b1 = bytes[1] ?? 0;
  const common: Common = {
    rumble: (b1 & FLAG_RUMBLE) !== 0,
    ackRequest: (b1 & FLAG_ACK_REQUEST) !== 0,
  };
  const address = ((bytes[2] ?? 0) << 16) | ((bytes[3] ?? 0) << 8) | (bytes[4] ?? 0);

  switch (id) {
    case OUTPUT_LEDS:
      return ok({
        type: 'leds',
        leds: [(b1 & 0x10) !== 0, (b1 & 0x20) !== 0, (b1 & 0x40) !== 0, (b1 & 0x80) !== 0],
        ...common,
      });
    case OUTPUT_REPORTING_MODE: {
      const mode = bytes[2] ?? 0;
      if (!isMode(mode)) return err('invalid-field', `mode ${hex2(mode)} is outside 0x30-0x3F`);
      return ok({
        type: 'reporting-mode',
        mode,
        continuous: (b1 & FLAG_ENABLE_OR_REGISTERS) !== 0,
        ...common,
      });
    }
    case OUTPUT_STATUS_REQUEST:
      return ok({ type: 'status-request', ...common });
    case OUTPUT_WRITE_MEMORY: {
      const space = spaceOf(b1);
      if (!space.ok) return space;
      const size = bytes[5] ?? 0;
      if (size < 1 || size > 16)
        return err('invalid-field', `write size ${String(size)} is outside 1-16`);
      return ok({
        type: 'write-memory',
        space: space.value,
        address,
        data: bytes.slice(6, 6 + size),
        ...common,
      });
    }
    default: {
      // OUTPUT_READ_MEMORY: the only ID left in LENGTHS.
      const space = spaceOf(b1);
      if (!space.ok) return space;
      const size = ((bytes[5] ?? 0) << 8) | (bytes[6] ?? 0);
      if (size < 1) return err('invalid-field', 'read size 0');
      return ok({ type: 'read-memory', space: space.value, address, size, ...common });
    }
  }
}
