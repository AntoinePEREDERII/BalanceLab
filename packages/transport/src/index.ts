export type {
  RawReport,
  Transport,
  TransportInfo,
  TransportKind,
  TransportState,
} from './contract.ts';

export { TRANSPORT_KINDS, TRANSPORT_STATES } from './kinds.ts';

export {
  BLREC_CALIBRATION_BYTES,
  BLREC_FORMAT,
  BLREC_VERSION,
  BlrecError,
  bytesToHex,
  decodeBlrec,
  encodeBlrec,
  hexToBytes,
  parseBlrec,
  serializeBlrec,
  type Blrec,
  type BlrecDirection,
  type BlrecErrorCode,
  type BlrecHeader,
  type BlrecRecord,
  type BlrecResult,
} from './blrec/blrec.ts';
export { recordTransport, type RecordOptions, type Recording } from './replay/recorder.ts';
export {
  clockOfTransport,
  ReplayError,
  ReplayTransport,
  type ReplayErrorCode,
  type ReplayOptions,
  type SentReport,
} from './replay/replay.ts';
export {
  SessionRecorder,
  type RecordingInfo,
  type SessionRecorderOptions,
} from './replay/session-recorder.ts';
export { realScheduler, type Scheduler } from './scheduler.ts';
export {
  BtHidError,
  BtHidTransport,
  createTauriBtHidBridge,
  type BtHidBridge,
  type BtHidErrorCode,
  type BtHidEvent,
  type BtHidOpenArgs,
  type BtHidOptions,
  type TauriApi,
} from './bt-hid/bt-hid.ts';
export {
  createTauriLinkPort,
  LINK_BAUD_RATE,
  LINK_USB_BRIDGES,
  linkUsbBridge,
  listTauriSerialPorts,
  type LinkPort,
  type TauriSerialApi,
  type TauriSerialEvent,
  type TauriSerialPortEntry,
} from './link/link-port.ts';
export {
  DEFAULT_MIN_FIRMWARE,
  LinkError,
  LinkSession,
  type HelloAck,
  type LinkDiagnostics,
  type LinkErrorKind,
  type LinkSessionOptions,
  type LinkStateMessage,
} from './link/link-session.ts';
export { LinkTransport, type LinkTransportOptions } from './link/link-transport.ts';
export {
  createWebSerialPort,
  requestLinkPort,
  type WebSerialLike,
  type WebSerialPortLike,
} from './link/web-serial.ts';
