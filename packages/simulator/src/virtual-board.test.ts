import {
  convert,
  decodeBoardData,
  decodeInput,
  parseCalibration,
  parseCalibrationRead,
  type InputReport,
} from '@balancelab/protocol';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE, rawFromKg, type BoardProfile } from './profile.ts';
import { VirtualBoard } from './virtual-board.ts';

const bytes = (hex: string) =>
  Uint8Array.from(hex.split(/\s+/).filter(Boolean), (h) => parseInt(h, 16));
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ');
const pad = (hexPrefix: string, length: number) => {
  const b = new Uint8Array(length);
  b.set(bytes(hexPrefix));
  return b;
};
/** Write `data` (hex) to `address`, as report 0x16 (PRT-25). */
const write = (space: 'eeprom' | 'registers', address: number, data: string) => {
  const d = bytes(data);
  const a = [(address >> 16) & 0xff, (address >> 8) & 0xff, address & 0xff];
  return pad(
    hex(Uint8Array.of(0x16, space === 'registers' ? 0x04 : 0x00, ...a, d.length, ...d)),
    22,
  );
};
/** Read `size` bytes at `address`, as report 0x17 (PRT-27). */
const read = (space: 'eeprom' | 'registers', address: number, size: number) =>
  Uint8Array.of(
    0x17,
    space === 'registers' ? 0x04 : 0x00,
    address >> 16,
    (address >> 8) & 0xff,
    address & 0xff,
    size >> 8,
    size & 0xff,
  );

function rig(profile: Partial<BoardProfile> = {}, seed = 1) {
  const scheduler = new VirtualScheduler();
  const board = new VirtualBoard({ scheduler, profile, seed });
  const out: { hex: string; bytes: Uint8Array; tUs: number }[] = [];
  board.onReport((b, tUs) => out.push({ hex: hex(b), bytes: b, tUs }));
  board.powerOn();
  const tx = (b: Uint8Array | string, settleMs = 20) => {
    board.receive(typeof b === 'string' ? bytes(b) : b);
    scheduler.advance(settleMs);
  };
  const init = () => {
    tx(write('registers', 0xa400f0, '55'));
    tx(write('registers', 0xa400fb, '00'));
    out.length = 0;
  };
  const decoded = (): InputReport[] =>
    out.map((o) => {
      const r = decodeInput(o.bytes);
      if (!r.ok) throw r.error;
      return r.value;
    });
  return { scheduler, board, out, tx, init, decoded };
}

describe('VirtualBoard conformance (one test per PRT fact)', () => {
  it('prt01_board_is_wiimote_with_extension: status says an extension is connected', () => {
    const { tx, out } = rig();
    tx('15 00');
    expect(out.map((o) => o.hex)).toEqual(['20 00 00 02 00 00 c0']);
  });

  it('prt02_board_name: the default profile carries the board name', () => {
    expect(DEFAULT_PROFILE.name).toBe('Nintendo RVL-WBC-01');
  });

  it('prt03_hid_ids: the default profile carries VID 0x057E and PID 0x0306', () => {
    expect([DEFAULT_PROFILE.vendorId, DEFAULT_PROFILE.productId]).toEqual([0x057e, 0x0306]);
  });

  it('prt04_extension_id: 00 00 A4 20 04 02 at 0xA400FA after init', () => {
    const { tx, init, decoded } = rig();
    init();
    tx(read('registers', 0xa400fa, 6));
    expect(decoded()).toMatchObject([{ type: 'read-data', error: 0, addressLow: 0x00fa }]);
    const r = decoded()[0];
    expect(r?.type === 'read-data' && hex(r.data)).toBe('00 00 a4 20 04 02');
  });

  it('prt05_calibration_layout: the block at 0xA40024 parses back to the profile', () => {
    const { tx, init, decoded } = rig();
    init();
    tx(read('registers', 0xa40024, 24));
    const data = decoded().flatMap((r) => (r.type === 'read-data' ? Array.from(r.data) : []));
    expect(parseCalibration(Uint8Array.from(data))).toEqual({
      ok: true,
      value: DEFAULT_PROFILE.calibration,
    });
  });

  it('prt06_piecewise_conversion: data converts back to the load put on the board', () => {
    const { tx, init, decoded, board } = rig();
    init();
    board.setLoad([5, 17, 30.5, 40]);
    tx('12 04 32', 10);
    const r = decoded().at(-1);
    expect(r?.type).toBe('data');
    if (r?.type !== 'data') return;
    const d = decodeBoardData(r.extension);
    if (!d.ok) throw d.error;
    convert(d.value.raw, DEFAULT_PROFILE.calibration).kg.forEach((kg, i) => {
      expect(kg).toBeCloseTo([5, 17, 30.5, 40][i] ?? 0, 1); // quantisation: about 0.01 kg per count
    });
  });

  it('prt06: negative loads go below c0, never clamped to it', () => {
    const { board } = rig();
    board.setLoad([-2, 0, 0, 0]);
    expect(board.rawValues()[0]).toBeLessThan(DEFAULT_PROFILE.calibration.kg0[0]);
  });

  it('prt07_sensor_layout: TR, BR, TL, BL big-endian in extension bytes 0–7', () => {
    const { tx, init, out, board } = rig();
    init();
    board.setLoad([17, 0, 0, 0]);
    tx('12 04 32', 10);
    // TR = c17 = 3200 = 0x0C80; the others at c0: 1600 = 0x0640, 1550 = 0x060E, 1650 = 0x0672.
    expect(out.at(-1)?.hex).toBe('32 00 00 0c 80 06 40 06 0e 06 72');
  });

  it('prt08_temperature_battery_bytes: extension byte 8 = temperature, 10 = battery, in 0x34 only', () => {
    const { tx, init, out } = rig({ temperatureRaw: 0x1c, batteryRaw: 0x7e });
    init();
    tx('12 04 34', 10);
    const ext = out.at(-1)?.bytes.slice(3);
    expect(ext?.length).toBe(19);
    expect([ext?.[8], ext?.[9], ext?.[10]]).toEqual([0x1c, 0x00, 0x7e]);
    expect(Array.from(ext?.slice(11) ?? [])).toEqual(new Array<number>(8).fill(0));
  });

  it('prt09_mode_0x32_and_0x34: 0x32 carries 8 extension bytes, 0x34 carries 19', () => {
    const { tx, init, out } = rig();
    init();
    tx('12 04 32', 10);
    expect(out.at(-1)?.bytes.length).toBe(11);
    tx('12 04 34', 10);
    expect(out.at(-1)?.bytes.length).toBe(22);
  });

  it('prt10_led_bit: 11 10 lights LED 1, seen in the status flags', () => {
    const { tx, out } = rig();
    tx('11 10');
    tx('15 00');
    expect(out.map((o) => o.hex)).toEqual(['20 00 00 12 00 00 c0']);
  });

  it('prt11_button_a_bit: reported as A (0x0008), in mode 0x30 on change', () => {
    const { board, scheduler, out } = rig();
    board.setButton(true);
    scheduler.advance(10);
    board.setButton(false);
    scheduler.advance(10);
    expect(out.map((o) => o.hex)).toEqual(['30 00 08', '30 00 00']);
  });

  it('prt15_irregular_sampling: seeded jitter makes intervals vary', () => {
    const { tx, init, out } = rig({ sampleJitterMs: 4 }, 7);
    init();
    tx('12 04 34', 200);
    const gaps = out.slice(1).map((o, i) => o.tUs - (out[i]?.tUs ?? 0));
    expect(new Set(gaps).size).toBeGreaterThan(3);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(6000);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(14000);
  });

  it('prt21_rawreport_has_no_transaction_header: reports start with the report ID', () => {
    const { tx, out } = rig();
    tx('15 00');
    expect(out[0]?.bytes[0]).toBe(0x20);
  });

  it('prt22_ack_request_bit, prt29_ack_layout: bit 0x02 asks for 0x22; every write is acknowledged once', () => {
    const { tx, out } = rig();
    tx('11 12');
    tx(write('eeprom', 0x0000, 'aa'));
    const w = write('eeprom', 0x0000, 'bb');
    w[1] = 0x02;
    tx(w);
    expect(out.map((o) => o.hex)).toEqual(['22 00 00 11 00', '22 00 00 16 00', '22 00 00 16 00']);
  });

  it('prt22_rumble_bit_ignored: bit 0x01 on any output report changes nothing else', () => {
    const { tx, init, out, board } = rig();
    tx('11 11'); // LED 1 + rumble
    expect(board.leds).toEqual([true, false, false, false]);
    init();
    tx('12 05 34', 10); // continuous + rumble
    expect([board.mode, board.continuous]).toEqual([0x34, true]);
    out.length = 0;
    tx('15 01', 3); // status request + rumble
    expect(out[0]?.hex).toBe('20 00 00 12 00 00 c0');
    const r = read('registers', 0xa400fa, 6);
    r[1] = 0x05; // registers + rumble
    out.length = 0;
    tx(r, 3);
    expect(out[0]?.hex.slice(0, 35)).toBe('21 00 00 50 00 fa 00 00 a4 20 04 02');
  });

  it('prt23_reporting_mode: power-up mode 0x30 sends nothing until a change', () => {
    const { scheduler, out, board } = rig();
    scheduler.advance(500);
    expect(out).toHaveLength(0);
    expect(board.mode).toBe(0x30);
    expect(board.continuous).toBe(false);
  });

  it('prt23_reporting_mode: continuous sends every sample; otherwise only on change', () => {
    const a = rig();
    a.init();
    a.tx('12 04 34', 100);
    expect(a.out).toHaveLength(10);
    const b = rig();
    b.init();
    b.tx('12 00 34', 100);
    expect(b.out).toHaveLength(1);
    b.board.setLoad([1, 1, 1, 1]);
    b.scheduler.advance(100);
    expect(b.out).toHaveLength(2);
  });

  it('prt23: other 0x3x modes are accepted but produce no data', () => {
    const { tx, out, board } = rig();
    tx('12 04 37', 100);
    expect(board.mode).toBe(0x37);
    expect(out).toHaveLength(0);
  });

  it('prt24_status_request_answers_0x20, prt26_status_layout: 15 00 gives 20 BB BB LF 00 00 VV', () => {
    const { tx, out, board } = rig({ batteryLow: true, statusBattery: 0x40 });
    board.setButton(true);
    out.length = 0;
    tx('15 00', 3);
    expect(out.map((o) => o.hex)).toContain('20 00 08 03 00 00 40');
  });

  it('prt25_write_register: EEPROM and register writes read back', () => {
    const { tx, decoded, init } = rig();
    tx(write('eeprom', 0x0100, '01 02 03'));
    tx(read('eeprom', 0x0100, 3));
    const r = decoded()[1];
    expect(r?.type === 'read-data' && hex(r.data)).toBe('01 02 03');
    init();
    tx(read('registers', 0xa400f0, 1));
    const reg = decoded()[0];
    expect(reg?.type === 'read-data' && hex(reg.data)).toBe('55');
  });

  it('prt27_read_register_request: bit 0x08 also selects the registers', () => {
    const { tx, init, decoded } = rig();
    init();
    const r = read('registers', 0xa400fa, 6);
    r[1] = 0x08;
    tx(r);
    expect(decoded()).toMatchObject([{ type: 'read-data', error: 0, addressLow: 0x00fa }]);
  });

  it('prt28_read_errors: 7 for absent hardware, 8 for a nonexistent address', () => {
    const { tx, init, decoded } = rig();
    init();
    tx(read('registers', 0xb00000, 4)); // IR camera
    tx(read('registers', 0xa20009, 1)); // speaker
    tx(read('registers', 0x123456, 1));
    tx(read('eeprom', 0x16ff, 2));
    expect(
      decoded().map((r) => r.type === 'read-data' && [r.error, r.addressLow, r.data.length]),
    ).toEqual([
      [7, 0x0000, 0],
      [7, 0x0009, 0],
      [8, 0x3456, 0],
      [8, 0x16ff, 0],
    ]);
  });

  it('prt30_data_report_layouts: 32 BB BB E0–E7 and 34 BB BB E0–E18', () => {
    const { tx, init, out, board } = rig();
    init();
    board.setButton(true);
    tx('12 04 34', 10);
    expect(out.at(-1)?.hex).toBe(
      '34 00 08 05 dc 06 40 06 0e 06 72 1a 00 83 00 00 00 00 00 00 00 00',
    );
  });

  it('prt31_buttons_field_position: the button field is big-endian in every report', () => {
    const { tx, out, board } = rig();
    board.setButton(true);
    tx('11 12');
    expect(out.map((o) => o.hex)).toContain('22 00 08 11 00');
  });

  it('prt32_extension_init_sequence: registers are readable only after the two writes', () => {
    const { tx, decoded, board } = rig();
    tx(read('registers', 0xa400fa, 6));
    tx(write('registers', 0xa400fb, '00')); // wrong order: not ready
    expect(board.extensionReady).toBe(false);
    tx(write('registers', 0xa400f0, '55'));
    tx(write('registers', 0xa400fb, '00'));
    expect(board.extensionReady).toBe(true);
    expect(decoded()[0]).toMatchObject({ type: 'read-data', error: 7 });
  });

  it('prt32: before init, data reports carry zero extension bytes', () => {
    const { tx, out, board } = rig();
    board.setLoad([10, 10, 10, 10]);
    tx('12 04 32', 10);
    expect(out.at(-1)?.hex).toBe('32 00 00 00 00 00 00 00 00 00 00');
  });

  it('prt33_read_chunking: 32 bytes come as two 0x21 reports, address +16; data waits', () => {
    const { tx, init, out } = rig({ responseDelayMs: 15 });
    init();
    tx('12 04 34', 10);
    out.length = 0;
    tx(read('registers', 0xa40020, 32), 30);
    // No data report until the last chunk has gone (PRT-33, verify).
    expect(out.slice(0, 2).map((o) => o.hex.slice(0, 17))).toEqual([
      '21 00 00 f0 00 20',
      '21 00 00 f0 00 30',
    ]);
    expect(out.slice(2).every((o) => o.bytes[0] === 0x34)).toBe(true);
  });

  it('prt33: with suspension off, data keeps flowing during a read', () => {
    const { tx, init, out } = rig({ responseDelayMs: 15, suspendDataDuringRead: false });
    init();
    tx('12 04 34', 10);
    out.length = 0;
    tx(read('registers', 0xa40020, 32), 30);
    expect(out.filter((o) => o.bytes[0] === 0x34).length).toBeGreaterThan(0);
  });

  it('prt34_calibration_checksum: the simulated block carries a valid CRC', () => {
    const { tx, init, decoded } = rig();
    init();
    tx(read('registers', 0xa40020, 32));
    tx(read('registers', 0xa40060, 2));
    const data = decoded().map((r) => (r.type === 'read-data' ? Array.from(r.data) : []));
    const region = Uint8Array.from([...(data[0] ?? []), ...(data[1] ?? [])]);
    const read60 = Uint8Array.from(data[2] ?? []);
    const parsed = parseCalibrationRead(region, read60);
    expect(parsed).toMatchObject({
      ok: true,
      value: { checksumOk: true, referenceTemperature: 0x1a, referenceBattery: 0x69 },
    });
  });

  it('prt35_address_spaces: EEPROM mirrored every 0x10000, registers over 0xA4/0xA5', () => {
    const { tx, init, decoded } = rig();
    init();
    tx(write('eeprom', 0x010010, '5a'));
    tx(read('eeprom', 0x000010, 1));
    tx(read('registers', 0xa4fffa, 6));
    tx(read('registers', 0xa500fa, 6));
    tx(write('registers', 0x990000, '01')); // absent space: accepted, ignored
    const r = decoded();
    expect(r[1]?.type === 'read-data' && hex(r[1].data)).toBe('5a');
    expect(r[2]?.type === 'read-data' && hex(r[2].data)).toBe('00 00 a4 20 04 02');
    expect(r[3]?.type === 'read-data' && hex(r[3].data)).toBe('00 00 a4 20 04 02');
    expect(r[4]).toMatchObject({ type: 'ack', report: 0x16, result: 0 });
  });

  it('prt35: an EEPROM write past 0x16FF is refused in the ack (simulator choice)', () => {
    const { tx, decoded } = rig();
    tx(write('eeprom', 0x16ff, '01 02'));
    expect(decoded()).toMatchObject([{ type: 'ack', report: 0x16, result: 8 }]);
  });

  it('prt38_f1_writes_accepted: 0xAA to 0xA400F1 is acknowledged and changes nothing else', () => {
    const { tx, init, out, decoded, board } = rig();
    init();
    board.setLoad([10, 10, 10, 10]);
    tx('12 00 32', 10);
    const before = out.at(-1)?.hex;
    out.length = 0;
    tx(write('registers', 0xa400f1, 'aa'));
    tx(write('registers', 0xa400f1, 'aa'));
    expect(out.map((o) => o.hex)).toEqual(['22 00 00 16 00', '22 00 00 16 00']);
    expect(board.extensionReady).toBe(true);
    out.length = 0;
    tx(read('registers', 0xa40024, 16));
    tx(read('registers', 0xa400fa, 6));
    const [cal, id] = decoded();
    expect(cal?.type === 'read-data' && hex(cal.data).slice(0, 11)).toBe('05 dc 06 40');
    expect(id?.type === 'read-data' && hex(id.data)).toBe('00 00 a4 20 04 02');
    tx('12 04 32', 10);
    expect(out.at(-1)?.hex).toBe(before);
  });

  it('prt36_response_timing: the answer delay comes from the profile', () => {
    const { tx, out } = rig({ responseDelayMs: 7 });
    tx('15 00');
    expect(out[0]?.tUs).toBe(7000);
  });

  it('prt37_idle_poweroff_configurable: off by default; after idlePowerOffMs when set', () => {
    const a = rig();
    a.scheduler.advance(3_600_000);
    expect(a.board.powered).toBe(true);
    const b = rig({ idlePowerOffMs: 1000 });
    const reasons: string[] = [];
    b.board.onPowerOff((r) => reasons.push(r));
    b.scheduler.advance(900);
    b.tx('15 00', 900); // activity restarts the count
    expect(b.board.powered).toBe(true);
    b.board.setButton(true);
    b.scheduler.advance(1000);
    expect(b.board.powered).toBe(false);
    expect(reasons).toEqual(['idle']);
  });
});

/** PRT-16: total force within ±9.1 N, in kg. */
const ACCURACY_KG = 9.1 / 9.80665;

/** Standard deviation of the converted total over 2,000 continuous 0x32 reports. */
function totalNoiseKg(profile: Partial<BoardProfile>, seed: number): number {
  const { tx, init, decoded, board } = rig(profile, seed);
  init();
  board.setLoad([15, 15, 15, 15]);
  tx('12 04 32', 20_000);
  const totals = decoded().flatMap((r) => {
    if (r.type !== 'data') return [];
    const d = decodeBoardData(r.extension);
    return d.ok ? [convert(d.value.raw, DEFAULT_PROFILE.calibration).totalKg] : [];
  });
  expect(totals.length).toBeGreaterThan(1900);
  const mean = totals.reduce((a, b) => a + b, 0) / totals.length;
  expect(Math.abs(mean - 60)).toBeLessThan(ACCURACY_KG);
  return Math.sqrt(totals.reduce((a, t) => a + (t - mean) ** 2, 0) / totals.length);
}

describe('PRT-16 accuracy', () => {
  it('prt16_noise_model_within_accuracy: default and moderate noise stay within ±9.1 N', () => {
    expect(totalNoiseKg({}, 1)).toBeLessThan(1e-9); // default: noiseless, quantisation only
    // 5 counts ≈ 0.05 kg per sensor: total σ ≈ 0.1 kg, so ±3σ is well inside ±0.93 kg.
    expect(3 * totalNoiseKg({ noiseRaw: 5 }, 11)).toBeLessThan(ACCURACY_KG);
  });

  it('prt16: the test detects a noise model beyond the accuracy', () => {
    expect(3 * totalNoiseKg({ noiseRaw: 40 }, 12)).toBeGreaterThan(ACCURACY_KG);
  });
});

describe('VirtualBoard model', () => {
  it('applies gain and offset errors around c0', () => {
    const { board } = rig({ gain: [1.1, 1, 1, 1], offset: [0, 20, 0, 0] });
    board.setLoad([17, 17, 0, 0]);
    const c = DEFAULT_PROFILE.calibration;
    expect(board.rawValues()[0]).toBeCloseTo(c.kg0[0] + 1.1 * (c.kg17[0] - c.kg0[0]));
    expect(board.rawValues()[1]).toBe(c.kg17[1] + 20);
    expect(rawFromKg(34, 0, 1700, 3400)).toBe(3400);
  });

  it('clamps quantised values to 0–0xFFFF', () => {
    const { tx, init, out, board } = rig();
    init();
    board.setLoad([-100, 10000, 0, 0]);
    tx('12 04 32', 10);
    expect(out.at(-1)?.hex.slice(9, 20)).toBe('00 00 ff ff');
  });

  it('same seed, same bytes; another seed, other bytes', () => {
    const run = (seed: number) => {
      const r = rig({ noiseRaw: 3, sampleJitterMs: 3 }, seed);
      r.init();
      r.board.setLoad([20, 20, 20, 20]);
      r.tx('12 04 34', 300);
      return r.out.map((o) => `${String(o.tUs)}:${o.hex}`);
    };
    expect(run(42)).toEqual(run(42));
    expect(run(42)).not.toEqual(run(43));
  });

  it('ignores unknown and malformed reports, and everything while off', () => {
    const { tx, out, board, scheduler } = rig();
    tx('10 01'); // rumble: not handled by the board model
    tx('15'); // too short
    tx('17 0c a4 00 00 00 01'); // both register bits: invalid
    expect(out).toHaveLength(0);
    board.powerOff();
    board.powerOff();
    board.receive(bytes('15 00'));
    board.setButton(true);
    scheduler.advance(100);
    expect(out).toHaveLength(0);
    board.powerOn();
    board.powerOn();
    expect(board.leds).toEqual([false, false, false, false]);
  });

  it('a power cycle forgets the init and the mode', () => {
    const { tx, init, board } = rig();
    init();
    tx('12 04 34');
    board.powerOff();
    board.powerOn();
    expect(board.extensionReady).toBe(false);
    expect(board.mode).toBe(0x30);
  });
});
