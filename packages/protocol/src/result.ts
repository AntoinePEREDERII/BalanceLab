/** Typed results: the codec never throws on bad input; it returns a `ProtocolError`. */

export type ProtocolErrorCode =
  | 'empty-report'
  | 'unknown-report'
  | 'bad-length'
  | 'invalid-field'
  | 'bad-calibration'
  | 'bad-checksum';

export class ProtocolError extends Error {
  override readonly name = 'ProtocolError';
  readonly code: ProtocolErrorCode;

  constructor(code: ProtocolErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: ProtocolError };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export const err = <T>(code: ProtocolErrorCode, message: string): Result<T> => ({
  ok: false,
  error: new ProtocolError(code, message),
});

/** Sensor values in the order used everywhere: top-right, bottom-right, top-left, bottom-left. */
export type Quad<T> = [tr: T, br: T, tl: T, bl: T];

export const hex2 = (n: number): string => `0x${n.toString(16).padStart(2, '0')}`;
