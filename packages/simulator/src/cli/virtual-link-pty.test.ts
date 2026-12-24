/**
 * End-to-end: the virtual Link behind a real pseudo-terminal, as the Rust
 * serial transport sees it. POSIX only (Linux, macOS): Windows has no pty.
 * The test waits on I/O with a deadline, never on a fixed sleep.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { closeSync, openSync, readSync, writeSync, constants } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encodeMessage, LinkFrameReader, type LinkMessage } from '@balancelab/link-protocol';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const BRIDGE = `${ROOT}tools/virtual-link/pty-bridge.py`;
const CLI = `${ROOT}packages/simulator/src/cli/virtual-link.ts`;

let child: ChildProcess | null = null;
afterEach(() => {
  child?.kill('SIGTERM');
  child = null;
});

function startBridge(args: string[]): Promise<string> {
  const proc = spawn('python3', [BRIDGE, '--', process.execPath, CLI, ...args], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  child = proc;
  return new Promise((resolve, reject) => {
    let text = '';
    proc.stdout.on('data', (chunk: Buffer) => {
      text += chunk.toString();
      const m = /^PTY (\S+)\n/.exec(text);
      if (m?.[1] !== undefined) resolve(m[1]);
    });
    proc.on('exit', (code) => {
      reject(new Error(`bridge exited with ${String(code)}`));
    });
  });
}

/** Reads messages from the pty until `done` holds or the deadline passes. */
async function readUntil(fd: number, done: (got: LinkMessage[]) => boolean, ms = 5000) {
  const reader = new LinkFrameReader();
  const got: LinkMessage[] = [];
  const buf = new Uint8Array(4096);
  const deadline = Date.now() + ms;
  while (!done(got)) {
    if (Date.now() > deadline) throw new Error(`timeout; got ${got.map((m) => m.type).join(',')}`);
    let n = 0;
    try {
      n = readSync(fd, buf);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EAGAIN') throw e;
    }
    if (n === 0) await new Promise((r) => setImmediate(r)); // yield to the event loop
    for (const r of reader.push(buf.slice(0, n))) if (r.ok) got.push(r.message);
  }
  return got;
}

describe.runIf(process.platform !== 'win32')('virtual Link over a pty (spec §12)', () => {
  it('handshake, scan, connect and live reports through the pty device', async () => {
    const path = await startBridge(['--seed', '5', '--load-kg', '60']);
    const fd = openSync(path, constants.O_RDWR | constants.O_NOCTTY | constants.O_NONBLOCK);
    try {
      const send = (m: LinkMessage) => writeSync(fd, encodeMessage(m));
      writeSync(fd, Uint8Array.of(0x00));
      send({ type: 'HELLO', protocolVersion: 1 });
      const hello = await readUntil(fd, (g) => g.some((m) => m.type === 'HELLO_ACK'));
      expect(hello[0]).toMatchObject({ type: 'HELLO_ACK', protocolVersion: 1 });

      send({ type: 'CONNECT', address: '02:00:00:00:00:01', pairing: 'host-pin' });
      const connect = await readUntil(fd, (g) =>
        g.some((m) => m.type === 'LINK_STATE' && m.state === 'connected'),
      );
      expect(connect.map((m) => (m.type === 'LINK_STATE' ? m.state : m.type))).toEqual([
        'connecting',
        'pairing',
        'LOG',
        'connected',
      ]);

      send({ type: 'REPORT_OUT', report: Uint8Array.of(0x15, 0x00) });
      const status = await readUntil(fd, (g) => g.some((m) => m.type === 'REPORT_IN'));
      const report = status.find((m) => m.type === 'REPORT_IN');
      expect(report?.type === 'REPORT_IN' ? report.report[0] : null).toBe(0x20);
    } finally {
      closeSync(fd);
    }
  }, 20_000);

  it('the bridge prints its usage and exits 2 without a command', async () => {
    const proc = spawn('python3', [BRIDGE], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    proc.stderr.on('data', (c: Buffer) => (err += c.toString()));
    const code = await new Promise((r) => proc.on('exit', r));
    expect(code).toBe(2);
    expect(err).toContain('Usage: pty-bridge.py');
  });
});
