/**
 * Connection problems of spec §11 that the person can act on. Every id has
 * a title, a body and actions in both languages (`connection.problem.*`).
 */
import { DeviceError } from '@balancelab/device';

export const CONNECTION_PROBLEMS = [
  /** Spec §11: Link unplugged or not found. */
  'link-not-found',
  /** Spec §11: HELLO_ACK reports an older firmware than the app needs. */
  'link-firmware-outdated',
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

export function toConnectionProblem(error: unknown): ConnectionProblem {
  if (error instanceof ConnectionProblemError) return error.problem;
  if (error instanceof DeviceError) return DEVICE_PROBLEMS[error.code];
  return 'unknown';
}
