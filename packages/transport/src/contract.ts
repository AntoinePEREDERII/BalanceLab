/**
 * Transport contract, copied verbatim from spec §6.3.
 * Any change to these types needs an ADR in docs/adr/ (CLAUDE.md, invariant 3).
 */

export type TransportKind =
  | 'sim' | 'replay' | 'link-serial' | 'link-webserial' | 'bt-hid' | 'webhid';

export interface RawReport {
  /** HID report ID followed by its payload, exactly as exchanged with the board
   *  (without the 0xA1/0xA2 L2CAP transaction header). */
  bytes: Uint8Array;
  /** Monotonic timestamp in microseconds, taken as close to the radio as possible. */
  tUs: number;
  /** Where the timestamp was taken: Link clock > native layer > JS. */
  clock: 'link' | 'native' | 'js';
}

export type TransportState =
  | 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

export interface Transport {
  readonly kind: TransportKind;
  readonly info: TransportInfo;            // adapter, OS, firmware version, board address…
  open(signal?: AbortSignal): Promise<void>;
  close(): Promise<void>;
  send(bytes: Uint8Array): Promise<void>;  // output report: [reportId, ...payload]
  onReport(listener: (r: RawReport) => void): () => void;
  onState(listener: (s: TransportState) => void): () => void;
}

/**
 * Descriptive metadata about a transport. Spec §6.3 names its content
 * ("adapter, OS, firmware version, board address…") without a type;
 * ADR-001 fixes this shape. Every field but `adapter` is optional, because
 * not every path knows it (the simulator has no firmware, for example).
 */
export interface TransportInfo {
  /** Human-readable adapter name, for example "BalanceLab Link" or "Simulator". */
  adapter: string;
  /** Operating system the native layer runs on, when there is one. */
  os?: string;
  /** Link dongle firmware version, for the link-serial and link-webserial paths. */
  firmwareVersion?: string;
  /** Bluetooth address of the board, when known. */
  boardAddress?: string;
}
