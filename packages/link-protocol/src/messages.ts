/**
 * Messages of the Link serial protocol v1 (spec §7.2, docs/link/serial-protocol.md).
 * Multi-byte integers on the serial line are little-endian. Raw board reports
 * inside REPORT_IN and REPORT_OUT are carried unchanged, report ID first (PRT-21).
 */

/** Protocol version exchanged in HELLO / HELLO_ACK. */
export const PROTOCOL_VERSION = 1;

/** Largest message body, in bytes. */
export const MAX_BODY_LENGTH = 1024;

/** Message type bytes. Host-to-Link types are below 0x80, Link-to-host types at 0x80 and above. */
export const MESSAGE_TYPES = {
  HELLO: 0x01,
  SCAN_START: 0x02,
  CONNECT: 0x03,
  DISCONNECT: 0x04,
  REPORT_OUT: 0x05,
  HELLO_ACK: 0x81,
  REPORT_IN: 0x85,
  LINK_STATE: 0x86,
  LOG: 0x87,
  ERROR: 0x88,
  BOARD_SAMPLE: 0x89,
} as const;

export type MessageTypeName = keyof typeof MESSAGE_TYPES;

/** Bits of HELLO_ACK.capabilities. Unknown bits are kept and ignored. */
export const CAPABILITIES = {
  /** Raw REPORT_IN / REPORT_OUT passthrough (the normal mode). */
  REPORT_PASSTHROUGH: 1 << 0,
  /** CONNECT honours the board-pin pairing mode as well as host-pin. */
  PIN_MODE_SELECT: 1 << 1,
  /** The Link can send BOARD_SAMPLE (degraded fallback). */
  BOARD_SAMPLE: 1 << 2,
} as const;

/** CONNECT pairing modes, by wire value. PRT-14 (verify): both PIN rules stay selectable. */
export const PAIRING_MODES = ['none', 'host-pin', 'board-pin'] as const;
export type PairingMode = (typeof PAIRING_MODES)[number];

/** LINK_STATE states, by wire value. */
export const LINK_STATES = [
  'idle',
  'scanning',
  'found',
  'connecting',
  'pairing',
  'connected',
  'disconnected',
] as const;
export type LinkBtState = (typeof LINK_STATES)[number];

/** LOG levels, by wire value. */
export const LOG_LEVELS = ['error', 'warn', 'info', 'debug'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

/** ERROR codes, by wire value minus one (0 is not used). */
export const LINK_ERROR_CODES = [
  'bad-frame',
  'unknown-type',
  'unsupported-version',
  'not-connected',
  'bluetooth',
  'busy',
  'bad-request',
] as const;
export type LinkErrorCode = (typeof LINK_ERROR_CODES)[number];

/** Bluetooth address in display order, lower case: "aa:bb:cc:dd:ee:ff". */
export type BtAddress = string;

export type LinkMessage =
  | { type: 'HELLO'; protocolVersion: number }
  | {
      type: 'HELLO_ACK';
      protocolVersion: number;
      firmwareVersion: { major: number; minor: number; patch: number };
      linkAddress: BtAddress;
      capabilities: number;
    }
  | { type: 'SCAN_START'; durationS: number }
  | { type: 'CONNECT'; address: BtAddress; pairing: PairingMode }
  | { type: 'DISCONNECT'; address: BtAddress }
  | { type: 'REPORT_OUT'; report: Uint8Array }
  | { type: 'REPORT_IN'; tUs: bigint; report: Uint8Array }
  | { type: 'LINK_STATE'; state: LinkBtState; address: BtAddress; status: number; name: string }
  | { type: 'LOG'; level: LogLevel; text: string }
  | { type: 'ERROR'; code: LinkErrorCode; text: string }
  | {
      type: 'BOARD_SAMPLE';
      tUs: bigint;
      /** Raw sensor values, order TR, BR, TL, BL (PRT-07), uncalibrated. */
      sensors: { tr: number; br: number; tl: number; bl: number };
      temperature: number;
      battery: number;
    };
