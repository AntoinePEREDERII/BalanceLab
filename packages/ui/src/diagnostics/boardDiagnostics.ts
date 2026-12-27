/**
 * What the Diagnostics screen (#44) reads from a board session and its
 * transport. Every value is shown as received: nothing here interprets the
 * battery or temperature bytes (#35 waits for the hardware results).
 */
import type { BoardSession } from '@balancelab/device';
import type { DataMode } from '@balancelab/protocol';
import type { LinkMessage } from '@balancelab/link-protocol';
import { BtHidTransport, LinkTransport, type Transport } from '@balancelab/transport';

/** The Link's answer to HELLO (spec §7.2). */
export type HelloAck = Extract<LinkMessage, { type: 'HELLO_ACK' }>;

/** PRT-26: the content of a status report (0x20), as the board sent it (#131). */
export interface StatusReading {
  battery: number;
  batteryLow: boolean;
}

/** Bytes kept by the session during initialisation (#131). */
export interface BoardDiagnostics {
  mode: DataMode;
  lastDataReportId: number | null;
  extensionId: Uint8Array | null;
  calibrationBlock: Uint8Array | null;
  referenceBlock: Uint8Array | null;
  calibrationSource: 'board' | 'cache' | 'playback' | null;
}

/** The members of BoardSession the screen uses; #131 adds the last two. */
export type DiagnosticsSession = Pick<BoardSession, 'onFrame' | 'onEvent'> & {
  readonly diagnostics: BoardDiagnostics;
  requestStatus: () => Promise<StatusReading>;
};

/** The session, when it offers the #131 members. */
export function diagnosticsSessionOf(session: BoardSession | null): DiagnosticsSession | null {
  if (session === null) return null;
  const candidate = session as Partial<DiagnosticsSession> & BoardSession;
  return typeof candidate.requestStatus === 'function' && 'diagnostics' in candidate
    ? (candidate as DiagnosticsSession)
    : null;
}

/** `04 02 A4 20 …`: bytes in upper-case hex, space-separated. */
export function toHex(bytes: Uint8Array | readonly number[] | null | undefined): string | null {
  if (bytes === null || bytes === undefined) return null;
  return Array.from(bytes, (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

/** `0x34`. */
export function hexByte(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(2, '0')}`;
}

/** The Link HELLO_ACK (spec §7.2), from a Link transport; null on other paths or before it. */
export function linkHelloOf(transport: Transport | null): HelloAck | null {
  return transport instanceof LinkTransport ? (transport.session.hello ?? null) : null;
}

/** The output method that last worked on Bluetooth direct (WBT-4, #18); null elsewhere. */
export function outputMethodOf(transport: Transport | null): string | null {
  return transport instanceof BtHidTransport ? (transport.outputMethod ?? null) : null;
}
