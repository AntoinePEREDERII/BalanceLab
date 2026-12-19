import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  TRANSPORT_KINDS,
  TRANSPORT_STATES,
  type RawReport,
  type Transport,
  type TransportInfo,
  type TransportKind,
  type TransportState,
} from './index.ts';

/*
 * Reference copy of spec §6.3. `pnpm typecheck` fails when the exported
 * contract drifts from it. Change both only through an ADR (CLAUDE.md, invariant 3).
 */
type SpecTransportKind = 'sim' | 'replay' | 'link-serial' | 'link-webserial' | 'bt-hid' | 'webhid';

interface SpecRawReport {
  bytes: Uint8Array;
  tUs: number;
  clock: 'link' | 'native' | 'js';
}

type SpecTransportState =
  'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

/** Not typed by the spec; shape fixed by ADR-001. */
interface SpecTransportInfo {
  adapter: string;
  os?: string;
  firmwareVersion?: string;
  boardAddress?: string;
}

interface SpecTransport {
  readonly kind: SpecTransportKind;
  readonly info: SpecTransportInfo;
  open(signal?: AbortSignal): Promise<void>;
  close(): Promise<void>;
  send(bytes: Uint8Array): Promise<void>;
  onReport(listener: (r: SpecRawReport) => void): () => void;
  onState(listener: (s: SpecTransportState) => void): () => void;
}

describe('Transport contract (spec §6.3)', () => {
  it('matches the spec types exactly', () => {
    expectTypeOf<TransportKind>().toEqualTypeOf<SpecTransportKind>();
    expectTypeOf<RawReport>().toEqualTypeOf<SpecRawReport>();
    expectTypeOf<TransportState>().toEqualTypeOf<SpecTransportState>();
    expectTypeOf<TransportInfo>().toEqualTypeOf<SpecTransportInfo>();
    expectTypeOf<Transport>().toEqualTypeOf<SpecTransport>();
  });

  it('lists every transport kind and state once', () => {
    expectTypeOf<(typeof TRANSPORT_KINDS)[number]>().toEqualTypeOf<TransportKind>();
    expectTypeOf<(typeof TRANSPORT_STATES)[number]>().toEqualTypeOf<TransportState>();
    expect(new Set(TRANSPORT_KINDS).size).toBe(6);
    expect(new Set(TRANSPORT_STATES).size).toBe(6);
  });
});
