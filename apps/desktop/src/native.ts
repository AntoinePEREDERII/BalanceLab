import { invoke } from '@tauri-apps/api/core';

/**
 * Tauri commands of spec §6.5. Every command still returns `NativeError`
 * with kind `notImplemented`; transports fill them in (threads T3 and T4).
 */
export const NATIVE_COMMANDS = [
  'transport_list',
  'transport_open',
  'transport_send',
  'transport_close',
  'bt_scan',
  'bt_pair',
  'input_start',
  'input_stop',
] as const;

export type NativeCommand = (typeof NATIVE_COMMANDS)[number];

/** Error shape serialised by `src-tauri/src/error.rs`. Keep both in step. */
export interface NativeError {
  kind: 'notImplemented';
  command: NativeCommand;
  message: string;
}

export function isNativeError(value: unknown): value is NativeError {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    candidate['kind'] === 'notImplemented' &&
    typeof candidate['message'] === 'string' &&
    NATIVE_COMMANDS.includes(candidate['command'] as NativeCommand)
  );
}

/** Calls a native command; rejects with a `NativeError` from the Rust side. */
export function callNative<T>(command: NativeCommand, args?: Record<string, unknown>): Promise<T> {
  return invoke<T>(command, args);
}
