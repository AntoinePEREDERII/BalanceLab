export type {
  RawReport,
  Transport,
  TransportInfo,
  TransportKind,
  TransportState,
} from './contract.ts';

import type { TransportKind, TransportState } from './contract.ts';

/** Every transport kind of spec §6.3, in the spec's order. */
export const TRANSPORT_KINDS = [
  'sim',
  'replay',
  'link-serial',
  'link-webserial',
  'bt-hid',
  'webhid',
] as const satisfies readonly TransportKind[];

/** Every transport state of spec §6.3, in the spec's order. */
export const TRANSPORT_STATES = [
  'idle',
  'connecting',
  'connected',
  'reconnecting',
  'disconnected',
  'error',
] as const satisfies readonly TransportState[];
