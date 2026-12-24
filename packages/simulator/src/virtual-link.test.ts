import {
  checkCompatibility,
  cobsEncode,
  crc16CcittFalse,
  encodeMessage,
  LinkFrameReader,
  type LinkMessage,
} from '@balancelab/link-protocol';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import type { BoardProfile } from './profile.ts';
import { VirtualBoard } from './virtual-board.ts';
import { HCI_STATUS, VirtualLink, type VirtualLinkOptions } from './virtual-link.ts';

const BOARD_A = '02:00:00:00:00:01';
const BOARD_B = '02:00:00:00:00:02';

function rig(options: Partial<VirtualLinkOptions> = {}, profiles: Partial<BoardProfile>[] = [{}]) {
  const scheduler = new VirtualScheduler();
  const boards = profiles.map(
    (p, i) =>
      new VirtualBoard({
        scheduler,
        profile: { address: i === 0 ? BOARD_A : BOARD_B, ...p },
        seed: i + 1,
      }),
  );
  const link = new VirtualLink({ scheduler, boards, ...options });
  const reader = new LinkFrameReader();
  const got: LinkMessage[] = [];
  const raw: Uint8Array[] = [];
  link.onData((bytes) => {
    raw.push(bytes);
    for (const r of reader.push(bytes)) {
      if (!r.ok) throw new Error(`the Link sent a bad frame: ${r.error.kind}`);
      got.push(r.message);
    }
  });
  const send = (m: LinkMessage, ms = 5) => {
    link.write(encodeMessage(m));
    scheduler.advance(ms);
  };
  const hello = () => {
    link.write(Uint8Array.of(0x00)); // resynchronise (serial-protocol.md §5)
    send({ type: 'HELLO', protocolVersion: 1 });
  };
  const take = () => got.splice(0, got.length);
  return { scheduler, boards, link, got, raw, send, hello, take };
}

const state = (m: LinkMessage) =>
  m.type === 'LINK_STATE'
    ? `${m.state} ${m.address} ${String(m.status)}${m.name ? ` ${m.name}` : ''}`
    : m.type;

/** One line per message: LINK_STATE as its fields, ERROR and LOG with their text. */
const show = (m: LinkMessage) =>
  m.type === 'ERROR' ? `ERROR ${m.code}` : m.type === 'LOG' ? `LOG ${m.level} ${m.text}` : state(m);

describe('VirtualLink handshake and version gate', () => {
  it('answers HELLO with HELLO_ACK: protocol 1, firmware 0.1.0, address, capabilities', () => {
    const { hello, got } = rig();
    hello();
    expect(got).toEqual([
      {
        type: 'HELLO_ACK',
        protocolVersion: 1,
        firmwareVersion: { major: 0, minor: 1, patch: 0 },
        linkAddress: '02:00:00:00:00:a0',
        capabilities: 0b011,
      },
    ]);
    const ack = got[0];
    if (ack?.type !== 'HELLO_ACK') throw new Error('no ack');
    expect(checkCompatibility(ack, { minFirmware: { major: 0, minor: 1, patch: 0 } })).toEqual({
      status: 'ok',
    });
  });

  it('another protocol version: HELLO_ACK, then ERROR unsupported-version, then only HELLO', () => {
    const { send, take } = rig();
    send({ type: 'HELLO', protocolVersion: 2 });
    expect(take().map((m) => (m.type === 'ERROR' ? `ERROR ${m.code}` : m.type))).toEqual([
      'HELLO_ACK',
      'ERROR unsupported-version',
    ]);
    send({ type: 'SCAN_START', durationS: 1 });
    expect(take()).toEqual([
      { type: 'ERROR', code: 'bad-request', text: 'send a compatible HELLO first' },
    ]);
    send({ type: 'HELLO', protocolVersion: 1 });
    send({ type: 'SCAN_START', durationS: 1 });
    expect(take().map((m) => m.type)).toEqual(['HELLO_ACK', 'LINK_STATE']);
  });

  it('firmware too old and Link too new reach the two update paths', () => {
    const old = rig({ firmwareVersion: { major: 0, minor: 0, patch: 9 } });
    old.hello();
    const newer = rig({ protocolVersion: 2 });
    newer.hello();
    const min = { minFirmware: { major: 0, minor: 1, patch: 0 } };
    const [a] = old.got;
    const [b] = newer.got;
    if (a?.type !== 'HELLO_ACK' || b?.type !== 'HELLO_ACK') throw new Error('no ack');
    expect(checkCompatibility(a, min).status).toBe('update-firmware');
    expect(checkCompatibility(b, min).status).toBe('update-app');
    expect(newer.got[1]).toMatchObject({ type: 'ERROR', code: 'unsupported-version' });
  });

  it('nothing but HELLO works before a compatible HELLO', () => {
    const { send, got } = rig();
    send({ type: 'REPORT_OUT', report: Uint8Array.of(0x15, 0x00) });
    expect(got).toEqual([
      { type: 'ERROR', code: 'bad-request', text: 'send a compatible HELLO first' },
    ]);
  });

  it('a silent Link answers nothing (the host retries, then gives up)', () => {
    const { hello, got } = rig({ faults: { silent: true } });
    hello();
    hello();
    expect(got).toHaveLength(0);
  });

  it('accepts its input in any chunking', () => {
    const { link, scheduler, got } = rig();
    for (const b of encodeMessage({ type: 'HELLO', protocolVersion: 1 }))
      link.write(Uint8Array.of(b));
    scheduler.advance(5);
    expect(got.map((m) => m.type)).toEqual(['HELLO_ACK']);
  });

  it('every answer comes after the configured latency', () => {
    const { link, scheduler, raw } = rig({ latencyMs: 7 });
    link.write(encodeMessage({ type: 'HELLO', protocolVersion: 1 }));
    scheduler.advance(6);
    expect(raw).toHaveLength(0);
    scheduler.advance(1);
    expect(raw).toHaveLength(1);
  });
});

describe('VirtualLink framing errors (link_session.c behaviour)', () => {
  const frame = (payload: number[]) => {
    const encoded = cobsEncode(Uint8Array.from(payload));
    return Uint8Array.from([...encoded, 0x00]);
  };

  it('a bad CRC gets ERROR bad-frame; an unknown type gets ERROR unknown-type', () => {
    const { link, scheduler, got } = rig();
    link.write(frame([0x01, 0x01, 0x00, 0x01, 0x00, 0x00]));
    const head = [0x7f, 0x00, 0x00];
    const crc = crc16CcittFalse(Uint8Array.from(head));
    link.write(frame([...head, crc & 0xff, crc >>> 8]));
    scheduler.advance(5);
    expect(got).toEqual([
      { type: 'ERROR', code: 'bad-frame', text: 'crc' },
      { type: 'ERROR', code: 'unknown-type', text: 'unknown-type' },
    ]);
  });

  it('a frame longer than any valid frame gets ERROR bad-frame once', () => {
    const { link, scheduler, got } = rig();
    link.write(new Uint8Array(LinkFrameReader.MAX_FRAME_BYTES + 10).fill(0x01));
    link.write(Uint8Array.of(0x00));
    scheduler.advance(5);
    expect(got).toEqual([{ type: 'ERROR', code: 'bad-frame', text: 'too-long' }]);
  });

  it('a Link-to-host message sent to the Link gets ERROR bad-request', () => {
    const { send, hello, take } = rig();
    hello();
    take();
    send({ type: 'LOG', level: 'info', text: 'hi' });
    expect(take()).toEqual([
      { type: 'ERROR', code: 'bad-request', text: 'Link-to-host message sent to the Link' },
    ]);
  });
});

describe('VirtualLink scan, connect, reports, disconnect', () => {
  it('scan: scanning, one found per board in range with its name, then idle', () => {
    const { hello, send, take, scheduler } = rig({}, [{}, { name: 'Nintendo RVL-WBC-01' }]);
    hello();
    take();
    send({ type: 'SCAN_START', durationS: 1 }, 1005);
    expect(take().map(show)).toEqual([
      'scanning 00:00:00:00:00:00 0',
      `found ${BOARD_A} 0 Nintendo RVL-WBC-01`,
      `found ${BOARD_B} 0 Nintendo RVL-WBC-01`,
      'idle 00:00:00:00:00:00 0',
    ]);
    scheduler.advance(1000);
    expect(take()).toEqual([]);
  });

  it('scan during a scan restarts the discovery (link_bridge.c)', () => {
    const { hello, send, take, scheduler } = rig();
    hello();
    take();
    send({ type: 'SCAN_START', durationS: 1 }, 800);
    send({ type: 'SCAN_START', durationS: 1 }, 900);
    expect(take().map(show)).toEqual([
      'scanning 00:00:00:00:00:00 0',
      `found ${BOARD_A} 0 Nintendo RVL-WBC-01`,
      'scanning 00:00:00:00:00:00 0',
      `found ${BOARD_A} 0 Nintendo RVL-WBC-01`,
    ]);
    scheduler.advance(99);
    expect(take()).toEqual([]); // the first scan's end was cancelled with it
    scheduler.advance(2); // 1 s after the restart, plus the serial latency
    expect(take().map(show)).toEqual(['idle 00:00:00:00:00:00 0']);
  });

  it('connect during a scan cancels the discovery and connects (flashing-and-pairing.md §6)', () => {
    const { hello, send, take, scheduler } = rig();
    hello();
    take();
    send({ type: 'SCAN_START', durationS: 10 }, 60);
    send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
    scheduler.advance(10_000);
    expect(take().map(show)).toEqual([
      'scanning 00:00:00:00:00:00 0',
      `found ${BOARD_A} 0 Nintendo RVL-WBC-01`,
      `connecting ${BOARD_A} 0`,
      `connected ${BOARD_A} 0`,
    ]);
  });

  it('scan while connecting is busy; scan while connected is allowed', () => {
    const { hello, send, take } = rig();
    hello();
    take();
    send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 0);
    send({ type: 'SCAN_START', durationS: 1 }, 150);
    send({ type: 'SCAN_START', durationS: 1 }, 1100);
    expect(take().map(show)).toEqual([
      `connecting ${BOARD_A} 0`,
      'ERROR busy',
      `connected ${BOARD_A} 0`,
      'scanning 00:00:00:00:00:00 0',
      `found ${BOARD_A} 0 Nintendo RVL-WBC-01`,
    ]);
  });

  it('scan: duration 0 uses the default duration', () => {
    const { hello, send, take, scheduler } = rig({ defaultScanS: 2 });
    hello();
    send({ type: 'SCAN_START', durationS: 0 }, 1990);
    expect(take().map(state).at(-1)).not.toMatch(/^idle/);
    scheduler.advance(20);
    expect(take().map(state)).toEqual(['idle 00:00:00:00:00:00 0']);
  });

  it('connect with a PIN rule: pairing comes with the PIN request and its LOG (PRT-14)', () => {
    const { hello, send, take, boards, link } = rig();
    hello();
    take();
    send({ type: 'CONNECT', address: BOARD_A, pairing: 'host-pin' }, 40);
    expect(take().map(show)).toEqual([`connecting ${BOARD_A} 0`]);
    send({ type: 'DISCONNECT', address: BOARD_B }, 110);
    expect(take().map(show)).toEqual([
      'ERROR not-connected',
      `pairing ${BOARD_A} 0`,
      'LOG info pin reply (host address reversed)',
      `connected ${BOARD_A} 0`,
    ]);
    expect(boards[0]?.powered).toBe(true);
    expect(link.connectedAddress).toBe(BOARD_A);
    const c = rig();
    c.hello();
    c.take();
    c.send({ type: 'CONNECT', address: BOARD_A, pairing: 'board-pin' }, 150);
    expect(c.take().map(show)).toContain('LOG info pin reply (board address reversed)');
  });

  it('disconnect while connecting cancels the pending connection', () => {
    const { hello, send, take, scheduler, boards, link } = rig();
    hello();
    take();
    send({ type: 'CONNECT', address: BOARD_A, pairing: 'host-pin' }, 20);
    send({ type: 'DISCONNECT', address: BOARD_A }, 0);
    scheduler.advance(500);
    expect(take().map(show)).toEqual([
      `connecting ${BOARD_A} 0`,
      `disconnected ${BOARD_A} ${String(HCI_STATUS.LOCAL_HOST_TERMINATED)}`,
    ]);
    expect(boards[0]?.powered).toBe(false);
    expect(link.connectedAddress).toBeNull();
  });

  it('a paired board connects by itself to the Link (LNK-15); an unpaired one cannot', () => {
    const { hello, send, take, scheduler, link } = rig();
    hello();
    take();
    expect(link.boardConnects(BOARD_A)).toBe(false); // not paired yet
    send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
    send({ type: 'DISCONNECT', address: BOARD_A }, 5);
    expect(link.boardConnects(BOARD_A)).toBe(false); // a connection without PIN makes no bond
    send({ type: 'CONNECT', address: BOARD_A, pairing: 'host-pin' }, 150);
    send({ type: 'DISCONNECT', address: BOARD_A }, 5);
    take();
    expect(link.boardConnects(BOARD_B)).toBe(false); // not in range
    expect(link.boardConnects(BOARD_A)).toBe(true);
    expect(link.boardConnects(BOARD_A)).toBe(false); // already connecting
    scheduler.advance(150);
    expect(take().map(show)).toEqual([
      'LOG info board connected to the Link',
      `connected ${BOARD_A} 0`,
    ]);
    expect(link.connectedAddress).toBe(BOARD_A);
  });

  it('live reports: REPORT_OUT reaches the board; REPORT_IN carries its answers on the Link clock', () => {
    const { hello, send, take, scheduler } = rig({ bootUs: 5_000_000 });
    hello();
    send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
    take();
    const t0 = scheduler.now();
    send({ type: 'REPORT_OUT', report: Uint8Array.of(0x15, 0x00) }, 10);
    const [status] = take();
    expect(status).toMatchObject({ type: 'REPORT_IN' });
    if (status?.type !== 'REPORT_IN') return;
    expect(Array.from(status.report)).toEqual([0x20, 0x00, 0x00, 0x02, 0x00, 0x00, 0xc0]);
    // The board answers 2 ms after the request (PRT-36 default): Link clock = boot + elapsed time.
    expect(status.tUs).toBe(BigInt(5_000_000 + Math.round((t0 + 2) * 1000)));
    send({ type: 'REPORT_OUT', report: Uint8Array.of(0x12, 0x04, 0x30) }, 0);
    send({ type: 'REPORT_OUT', report: Uint8Array.of(0x12, 0x04, 0x34) }, 100);
    const data = take().filter((m) => m.type === 'REPORT_IN' && m.report[0] === 0x34);
    expect(data.length).toBeGreaterThanOrEqual(9);
  });

  it('errors: REPORT_OUT unconnected, busy connect, unknown address, connect fault', () => {
    const a = rig();
    a.hello();
    a.take();
    a.send({ type: 'REPORT_OUT', report: Uint8Array.of(0x15, 0x00) });
    a.send({ type: 'CONNECT', address: '02:00:00:00:00:99', pairing: 'none' }, 150);
    a.send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 0);
    a.send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
    a.send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 5);
    expect(a.take().map(show)).toEqual([
      'ERROR not-connected',
      'connecting 02:00:00:00:00:99 0',
      `disconnected 02:00:00:00:00:99 ${String(HCI_STATUS.PAGE_TIMEOUT)}`,
      `connecting ${BOARD_A} 0`,
      'ERROR busy',
      `connected ${BOARD_A} 0`,
      'ERROR busy',
    ]);
    const b = rig({ faults: { connectStatus: 0x05 } });
    b.hello();
    b.take();
    b.send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
    expect(b.take().map(state).at(-1)).toBe(`disconnected ${BOARD_A} 5`);
    expect(b.boards[0]?.powered).toBe(false);
  });

  it('disconnect: by the host, out of range, or the board powering off', () => {
    const a = rig();
    a.hello();
    a.send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
    a.take();
    a.send({ type: 'DISCONNECT', address: BOARD_B });
    a.send({ type: 'DISCONNECT', address: BOARD_A });
    expect(a.take().map((m) => (m.type === 'ERROR' ? `ERROR ${m.code}` : state(m)))).toEqual([
      'ERROR not-connected',
      `disconnected ${BOARD_A} ${String(HCI_STATUS.LOCAL_HOST_TERMINATED)}`,
    ]);
    expect(a.boards[0]?.powered).toBe(false);
    expect(a.link.connectedAddress).toBeNull();

    a.send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
    a.take();
    a.link.dropConnection();
    a.link.dropConnection();
    a.scheduler.advance(5);
    expect(a.take().map(state)).toEqual([
      `disconnected ${BOARD_A} ${String(HCI_STATUS.CONNECTION_TIMEOUT)}`,
    ]);

    const b = rig({}, [{ idlePowerOffMs: 300 }]);
    b.hello();
    b.send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
    b.take();
    b.scheduler.advance(400);
    expect(b.take().map(state)).toEqual([
      `disconnected ${BOARD_A} ${String(HCI_STATUS.REMOTE_USER_TERMINATED)}`,
    ]);
  });

  it('dropped reports are seeded: same seed, same losses', () => {
    const run = (seed: number) => {
      const r = rig({ seed, faults: { dropReportIn: 0.3 } });
      r.hello();
      r.send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
      r.send({ type: 'REPORT_OUT', report: Uint8Array.of(0x12, 0x04, 0x30) }, 1000);
      return r.take().flatMap((m) => (m.type === 'REPORT_IN' ? [m.tUs.toString()] : []));
    };
    const all = rig();
    all.hello();
    all.send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
    all.send({ type: 'REPORT_OUT', report: Uint8Array.of(0x12, 0x04, 0x30) }, 1000);
    const total = all.take().filter((m) => m.type === 'REPORT_IN').length;
    expect(run(4)).toEqual(run(4));
    expect(run(4)).not.toEqual(run(5));
    expect(run(4).length).toBeLessThan(total);
    expect(run(4).length).toBeGreaterThan(total * 0.5);
  });

  it('shutdown cancels pending work and powers the board off', () => {
    const { hello, send, take, link, scheduler, boards } = rig();
    hello();
    send({ type: 'CONNECT', address: BOARD_A, pairing: 'none' }, 150);
    send({ type: 'SCAN_START', durationS: 1 }, 0);
    take();
    link.shutdown();
    scheduler.advance(2000);
    expect(take()).toEqual([]);
    expect(boards[0]?.powered).toBe(false);
  });
});
