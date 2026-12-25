import { encodeMessage, LinkFrameReader, type LinkMessage } from '@balancelab/link-protocol';
import { encodeOutput, extensionInitReports } from '@balancelab/protocol';
import { VirtualScheduler } from '@balancelab/transport/testing';
import { describe, expect, it } from 'vitest';
import { parseVirtualLinkArgs, startVirtualLink, UsageError } from './virtual-link-cli.ts';

describe('virtual-link command line', () => {
  it('defaults: seed 1, one empty board, no faults', () => {
    expect(parseVirtualLinkArgs([])).toEqual({ seed: 1, boards: 1, loadKg: 0, faults: {} });
    expect(parseVirtualLinkArgs(['--help'])).toBeNull();
    expect(parseVirtualLinkArgs(['--', '--seed', '2'])).toMatchObject({ seed: 2 });
  });

  it('parses every option', () => {
    expect(
      parseVirtualLinkArgs([
        ...['--seed', '7', '--boards', '2', '--load-kg', '70', '--firmware', '0.0.9'],
        ...['--protocol', '2', '--latency-ms', '3', '--drop-report-in', '0.1'],
        ...['--connect-status', '4', '--silent'],
      ]),
    ).toEqual({
      seed: 7,
      boards: 2,
      loadKg: 70,
      firmwareVersion: { major: 0, minor: 0, patch: 9 },
      protocolVersion: 2,
      latencyMs: 3,
      faults: { dropReportIn: 0.1, connectStatus: 4, silent: true },
    });
  });

  it.each([
    [['--boards', '10']],
    [['--boards']],
    [['--seed', 'x']],
    [['--drop-report-in', '2']],
    [['--firmware', '1.2']],
    [['--firmware', '1.2.300']],
    [['--verbose']],
  ])('refuses %j', (argv) => {
    expect(() => parseVirtualLinkArgs(argv)).toThrow(UsageError);
  });

  it('wires the streams: HELLO in, HELLO_ACK out; the load reaches the boards', () => {
    const scheduler = new VirtualScheduler();
    let input: (bytes: Uint8Array) => void = () => undefined;
    const reader = new LinkFrameReader();
    const got: LinkMessage[] = [];
    const options = parseVirtualLinkArgs(['--boards', '2', '--load-kg', '80', '--seed', '3']);
    if (options === null) throw new Error('no options');
    const link = startVirtualLink(
      options,
      {
        onInput: (l) => (input = l),
        write: (bytes) => {
          for (const r of reader.push(bytes)) if (r.ok) got.push(r.message);
        },
      },
      scheduler,
    );
    const send = (m: LinkMessage, ms: number) => {
      input(encodeMessage(m));
      scheduler.advance(ms);
    };
    send({ type: 'HELLO', protocolVersion: 1 }, 5);
    send({ type: 'SCAN_START', durationS: 1 }, 1005);
    send({ type: 'CONNECT', address: '02:00:00:00:00:02', pairing: 'none' }, 150);
    for (const r of extensionInitReports().slice(0, 2)) {
      const bytes = encodeOutput(r);
      if (!bytes.ok) throw new Error('encode');
      send({ type: 'REPORT_OUT', report: bytes.value }, 10); // PRT-32 init
    }
    send({ type: 'REPORT_OUT', report: Uint8Array.of(0x12, 0x04, 0x32) }, 30);
    expect(
      got.slice(0, 5).map((m) => (m.type === 'LINK_STATE' ? `${m.state} ${m.address}` : m.type)),
    ).toEqual([
      'HELLO_ACK',
      'scanning 00:00:00:00:00:00',
      'found 02:00:00:00:00:01',
      'found 02:00:00:00:00:02',
      'idle 00:00:00:00:00:00',
    ]);
    expect(link.connectedAddress).toBe('02:00:00:00:00:02');
    const data = got.find((m) => m.type === 'REPORT_IN' && m.report[0] === 0x32);
    if (data?.type !== 'REPORT_IN') throw new Error('no data report');
    // Mode 0x32: TR at bytes 3–4, big-endian, well above its 0 kg point (1500) at 20 kg.
    const tr = ((data.report[3] ?? 0) << 8) | (data.report[4] ?? 0);
    expect(tr).toBeGreaterThan(2500);
  });
});
