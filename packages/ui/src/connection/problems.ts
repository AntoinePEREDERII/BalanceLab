/**
 * Connection problems of spec §11 that the person can act on. Every id has
 * a title, a body and actions in both languages (`connection.problem.*`).
 */
import { DeviceError } from '@balancelab/device';
import { LinkError, type LinkErrorKind } from '@balancelab/transport';

export const CONNECTION_PROBLEMS = [
  /** Spec §11: Link unplugged or not found. */
  'link-not-found',
  /** Another program holds the Link's serial port (desktop remedy `closeOtherApp`). */
  'link-port-busy',
  /** Spec §11: HELLO_ACK reports an older firmware than the app needs. */
  'link-firmware-outdated',
  /** Spec §11: HELLO_ACK reports a newer protocol than this app speaks. */
  'link-app-outdated',
  /** Spec §11: the board does not answer (timeout). */
  'board-not-answering',
  /** The device answered but is not a balance board (PRT-01 extension id). */
  'not-a-board',
  /** Spec §11: no valid calibration, read or cached; measurements are blocked. */
  'calibration-blocked',
  /** The chosen `.blrec` file could not be read (spec §6.8). */
  'recording-invalid',
  /** Anything else: retry, and the diagnostics say more. */
  'unknown',
] as const;
export type ConnectionProblem = (typeof CONNECTION_PROBLEMS)[number];

/** What a path adapter throws when it knows which problem the person faces. */
export class ConnectionProblemError extends Error {
  override readonly name = 'ConnectionProblemError';
  readonly problem: ConnectionProblem;
  constructor(problem: ConnectionProblem, message: string) {
    super(message);
    this.problem = problem;
  }
}

const DEVICE_PROBLEMS: Record<DeviceError['code'], ConnectionProblem> = {
  timeout: 'board-not-answering',
  'read-error': 'board-not-answering',
  'not-a-board': 'not-a-board',
  'bad-calibration': 'calibration-blocked',
  stopped: 'unknown',
};

/** What the Link session's errors mean for the person (docs/link/transports.md). */
const LINK_PROBLEMS: Partial<Record<LinkErrorKind, ConnectionProblem>> = {
  'firmware-outdated': 'link-firmware-outdated',
  'app-outdated': 'link-app-outdated',
  port: 'link-not-found',
  'no-answer': 'link-not-found',
  unplugged: 'link-not-found',
  'connect-failed': 'board-not-answering',
  'connect-timeout': 'board-not-answering',
};

export function toConnectionProblem(error: unknown): ConnectionProblem {
  if (error instanceof ConnectionProblemError) return error.problem;
  if (error instanceof DeviceError) return DEVICE_PROBLEMS[error.code];
  if (error instanceof LinkError) {
    if (isPortBusy(error.cause)) return 'link-port-busy';
    return LINK_PROBLEMS[error.kind] ?? 'unknown';
  }
  return 'unknown';
}

/** A desktop `NativeError` of kind `serial` whose remedy is to close the other program. */
function isPortBusy(cause: unknown): boolean {
  return (
    typeof cause === 'object' &&
    cause !== null &&
    'kind' in cause &&
    cause.kind === 'serial' &&
    'remedy' in cause &&
    cause.remedy === 'closeOtherApp'
  );
}

/** Message of an Error, or of a serialised NativeError, for diagnostics. */
export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String(error.message);
  }
  return String(error);
}
