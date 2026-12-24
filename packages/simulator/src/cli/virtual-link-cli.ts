/**
 * The virtual Link as a process: Link serial protocol v1 on stdin and stdout.
 * `tools/virtual-link/pty-bridge.py` puts it behind a pseudo-terminal, so the
 * Rust serial transport (`bl-native-serial`) can open it like a real Link
 * (spec §12, docs/link/virtual-link.md).
 */
import type { FirmwareVersion } from '@balancelab/link-protocol';
import type { Scheduler } from '@balancelab/transport';
import { VirtualBoard } from '../virtual-board.ts';
import { VirtualLink, type VirtualLinkFaults } from '../virtual-link.ts';

export interface VirtualLinkCliOptions {
  seed: number;
  /** Boards in range, at addresses 02:00:00:00:00:01, :02, … */
  boards: number;
  /** Total load on each board, in kg, spread evenly over the four sensors. */
  loadKg: number;
  firmwareVersion?: FirmwareVersion;
  protocolVersion?: number;
  latencyMs?: number;
  faults: VirtualLinkFaults;
}

export const USAGE = `Usage: virtual-link [options]
Speaks Link serial protocol v1 on stdin and stdout (binary).
  --seed N              PRNG seed (default 1)
  --boards N            boards in range, 0 to 9 (default 1)
  --load-kg KG          load on each board, spread evenly (default 0)
  --firmware X.Y.Z      firmware version in HELLO_ACK (default 0.1.0)
  --protocol N          protocol version spoken (default 1)
  --latency-ms MS       serial latency of each message (default 1)
  --drop-report-in P    seeded probability of losing a REPORT_IN (default 0)
  --connect-status HCI  every CONNECT fails with this HCI status (default 0: success)
  --silent              never answer
  --help                this text`;

export class UsageError extends Error {}

function number(flag: string, value: string | undefined, min: number, max: number): number {
  const n = Number(value);
  if (value === undefined || value === '' || !Number.isFinite(n) || n < min || n > max) {
    throw new UsageError(`${flag} needs a number from ${String(min)} to ${String(max)}`);
  }
  return n;
}

function version(value: string | undefined): FirmwareVersion {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(value ?? '');
  const parts = m?.slice(1).map(Number) ?? [];
  const [major, minor, patch] = parts;
  if (
    major === undefined ||
    minor === undefined ||
    patch === undefined ||
    parts.some((p) => p > 255)
  ) {
    throw new UsageError('--firmware needs X.Y.Z, each from 0 to 255');
  }
  return { major, minor, patch };
}

/** Parses the command line; returns null for --help. Throws UsageError. */
export function parseVirtualLinkArgs(argv: readonly string[]): VirtualLinkCliOptions | null {
  const o: VirtualLinkCliOptions = { seed: 1, boards: 1, loadKg: 0, faults: {} };
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    const next = () => argv[++i];
    switch (flag) {
      case '--': // pnpm passes the separator through
        break;
      case '--help':
        return null;
      case '--seed':
        o.seed = Math.trunc(number(flag, next(), 0, 2 ** 32 - 1));
        break;
      case '--boards':
        o.boards = Math.trunc(number(flag, next(), 0, 9));
        break;
      case '--load-kg':
        o.loadKg = number(flag, next(), 0, 300);
        break;
      case '--firmware':
        o.firmwareVersion = version(next());
        break;
      case '--protocol':
        o.protocolVersion = Math.trunc(number(flag, next(), 0, 255));
        break;
      case '--latency-ms':
        o.latencyMs = number(flag, next(), 0, 10_000);
        break;
      case '--drop-report-in':
        o.faults.dropReportIn = number(flag, next(), 0, 1);
        break;
      case '--connect-status':
        o.faults.connectStatus = Math.trunc(number(flag, next(), 0, 255));
        break;
      case '--silent':
        o.faults.silent = true;
        break;
      default:
        throw new UsageError(`unknown option ${String(flag)}`);
    }
  }
  return o;
}

export interface ByteStreams {
  /** Subscribes to host → Link bytes. */
  onInput(listener: (bytes: Uint8Array) => void): void;
  /** Link → host bytes. */
  write(bytes: Uint8Array): void;
}

/** Builds the boards and the Link and wires them to the byte streams. */
export function startVirtualLink(
  options: VirtualLinkCliOptions,
  streams: ByteStreams,
  scheduler: Scheduler,
): VirtualLink {
  const boards = Array.from({ length: options.boards }, (_, i) => {
    const board = new VirtualBoard({
      scheduler,
      profile: { address: `02:00:00:00:00:0${String(i + 1)}` },
      seed: options.seed + i,
    });
    const quarter = options.loadKg / 4;
    board.setLoad([quarter, quarter, quarter, quarter]);
    return board;
  });
  const link = new VirtualLink({
    scheduler,
    boards,
    seed: options.seed,
    faults: options.faults,
    ...(options.firmwareVersion === undefined ? {} : { firmwareVersion: options.firmwareVersion }),
    ...(options.protocolVersion === undefined ? {} : { protocolVersion: options.protocolVersion }),
    ...(options.latencyMs === undefined ? {} : { latencyMs: options.latencyMs }),
  });
  link.onData((bytes) => {
    streams.write(bytes);
  });
  streams.onInput((bytes) => {
    link.write(bytes);
  });
  return link;
}
