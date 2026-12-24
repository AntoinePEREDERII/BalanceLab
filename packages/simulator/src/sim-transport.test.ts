import { crc32 } from '@balancelab/protocol';
import type { RawReport, TransportState } from '@balancelab/transport';
import { describeTransportContract, VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { SimTransport, SimTransportError } from './sim-transport.ts';

const bytes = (hex: string) =>
  Uint8Array.from(hex.split(/\s+/).filter(Boolean), (h) => parseInt(h, 16));
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ');
const padHex = (h: string, length: number) => {
  const b = new Uint8Array(length);
  b.set(bytes(h));
  return hex(b);
};

describeTransportContract('sim', () => {
  const scheduler = new VirtualScheduler();
  const transport = new SimTransport({ scheduler });
  return {
    transport,
    produceReports: async () => {
      await transport.send(Uint8Array.of(0x15, 0x00));
      scheduler.advance(50);
    },
  };
});

describe('SimTransport', () => {
  it('reports the simulator adapter and the board address', () => {
    const t = new SimTransport({ profile: { address: '02:00:00:00:00:2a' } });
    expect(t.kind).toBe('sim');
    expect(t.info).toEqual({ adapter: 'Simulator', boardAddress: '02:00:00:00:00:2a' });
  });

  it('refuses a second open with a typed error, and reopens after close', async () => {
    const t = new SimTransport({ scheduler: new VirtualScheduler(), seed: 3 });
    await t.open();
    await expect(t.open()).rejects.toMatchObject({ code: 'already-open' });
    await t.close();
    await t.open();
    expect(t.state).toBe('connected');
    expect(t.board.powered).toBe(true);
    await expect(t.open(AbortSignal.abort())).rejects.toBeInstanceOf(SimTransportError);
  });

  it('prt37: an idle power-off disconnects the transport', async () => {
    const scheduler = new VirtualScheduler();
    const t = new SimTransport({ scheduler, profile: { idlePowerOffMs: 500 } });
    const states: TransportState[] = [];
    t.onState((s) => states.push(s));
    await t.open();
    scheduler.advance(600);
    expect(states).toEqual(['connecting', 'connected', 'disconnected']);
    await expect(t.send(bytes('15 00'))).rejects.toMatchObject({ code: 'not-open' });
  });

  it('init transcript: status, init writes, ID, calibration, reporting mode, data (PRT-32), byte for byte', async () => {
    const scheduler = new VirtualScheduler();
    const t = new SimTransport({ scheduler });
    const seen: RawReport[] = [];
    t.onReport((r) => seen.push(r));
    await t.open();
    const step = async (out: string, ms = 20) => {
      await t.send(bytes(out));
      scheduler.advance(ms);
    };
    await step('15 00'); // PRT-24
    await step(padHex('16 04 a4 00 f0 01 55', 22)); // PRT-32 step 1
    await step(padHex('16 04 a4 00 fb 01 00', 22)); // PRT-32 step 2
    await step('17 04 a4 00 fa 00 06'); // PRT-04
    await step('17 04 a4 00 20 00 20'); // PRT-05, PRT-34
    await step('17 04 a4 00 60 00 02'); // PRT-34
    await step('12 04 34', 25); // PRT-23, PRT-09

    // Synthetic default calibration: c0 05dc 0640 060e 0672, c17 0c80 0cda 0cb7 0d0c, c34 132e 1379 1365 13b0.
    const cal = '05 dc 06 40 06 0e 06 72 0c 80 0c da 0c b7 0d 0c 13 2e 13 79 13 65 13 b0';
    const crc = crc32(bytes(`${cal} 01 69 1a 01`)); // PRT-34 order: 0x24–0x3B, 0x20–0x21, 0x60–0x61
    const crcHex = hex(
      Uint8Array.of(crc >>> 24, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff),
    );
    const data = padHex('34 00 00 05 dc 06 40 06 0e 06 72 1a 00 83', 22);

    expect(seen.map((r) => hex(r.bytes))).toEqual([
      '20 00 00 02 00 00 c0',
      '22 00 00 16 00',
      '22 00 00 16 00',
      padHex('21 00 00 50 00 fa 00 00 a4 20 04 02', 22),
      `21 00 00 f0 00 20 01 69 00 00 ${cal.slice(0, 35)}`,
      `21 00 00 f0 00 30 ${cal.slice(36)} ${crcHex}`,
      padHex('21 00 00 10 00 60 1a 01', 22),
      data,
      data,
    ]);
    expect(seen.every((r) => r.clock === 'js')).toBe(true);
    expect(seen.map((r) => r.tUs)).toEqual([
      2000, 22000, 42000, 62000, 82000, 84000, 102000, 130000, 140000,
    ]);
  });
});
