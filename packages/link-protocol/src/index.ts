/** BalanceLab Link serial protocol v1 (spec §7.2), with test vectors shared with the firmware. */
export const PACKAGE_NAME = '@balancelab/link-protocol';

export { cobsDecode, cobsEncode, cobsMaxEncodedLength, type CobsResult } from './cobs.ts';
export {
  decodeFrame,
  encodeMessage,
  type DecodeError,
  type DecodeErrorKind,
  type DecodeResult,
} from './codec.ts';
export { crc16CcittFalse } from './crc16.ts';
export { formatAddress, fromHex, parseAddress, toHex } from './hex.ts';
export {
  CAPABILITIES,
  LINK_ERROR_CODES,
  LINK_STATES,
  LOG_LEVELS,
  MAX_BODY_LENGTH,
  MESSAGE_TYPES,
  PAIRING_MODES,
  PROTOCOL_VERSION,
  type BtAddress,
  type LinkBtState,
  type LinkErrorCode,
  type LinkMessage,
  type LogLevel,
  type MessageTypeName,
  type PairingMode,
} from './messages.ts';
export { LinkFrameReader } from './reader.ts';
export {
  checkCompatibility,
  webFlasherUrl,
  WEB_FLASHER_URL,
  type Compatibility,
  type FirmwareVersion,
} from './version.ts';
