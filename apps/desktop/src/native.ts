import { isBluetoothRemedy, type BluetoothRemedy } from '@balancelab/ui';
import { invoke } from '@tauri-apps/api/core';

/**
 * Tauri commands of spec §6.5. The Bluetooth direct commands follow the
 * interface fixed on issue #57; the others still return `NativeError` with kind
 * `notImplemented` until their thread fills them in.
 */
export const NATIVE_COMMANDS = [
  'transport_list',
  'transport_open',
  'transport_send',
  'transport_close',
  'bt_scan',
  'bt_pair',
  'bt_pair_cancel',
  'input_start',
  'input_stop',
  'recording_save',
] as const;

export type NativeCommand = (typeof NATIVE_COMMANDS)[number];

/** Error shapes serialised by `src-tauri/src/error.rs`. Keep both in step. */
export type NativeError =
  | { kind: 'notImplemented'; command: NativeCommand; message: string }
  | { kind: 'invalidArgument'; command: NativeCommand; message: string }
  | { kind: 'storage'; command: NativeCommand; message: string }
  | {
      kind: 'bluetooth';
      command: NativeCommand;
      remedy: BluetoothRemedy;
      message: string;
      /** Where the Windows pairing sequence stopped. */
      failure?:
        | 'no-adapter'
        | 'board-not-found'
        | 'authentication-failed'
        | 'hid-service-failed'
        | 'hid-device-timeout'
        | 'cancelled';
      /** Pairing-assistant advice ids, Windows only. */
      advice?: string[];
    }
  | {
      /** A Link serial port error (spec §11). */
      kind: 'serial';
      command: NativeCommand;
      /** Link unplugged or wrong port, port open in another program, or an I/O error. */
      remedy: 'plugInLink' | 'closeOtherApp' | 'replugLink';
      message: string;
    };

/** A device seen by `bt_scan`. */
export interface BtDevice {
  address: string;
  name: string;
  kind: 'board' | 'wiiRemote' | 'other';
  paired: boolean;
  /** Windows only: the HID path to open with `transport_open`, when the board's HID device is present (#84). */
  hidPath?: string;
}

/** Progress of `bt_pair`, sent on its `onStep` channel. */
export type PairingStep =
  | { step: 'scanning'; round: number }
  | { step: 'found' }
  | { step: 'removingStale' }
  | { step: 'authenticating'; pinSource: string; attempt: number }
  | { step: 'enablingHidService' }
  | { step: 'waitingForHid' }
  | { step: 'paired' };

/** What `bt_pair` returns. */
export interface PairingResult {
  /** Address of the paired board, as in `bt_scan`: the board identity, never the HID path. */
  address: string;
  pinSource: 'host-address-reversed' | 'board-address-reversed' | null;
  authAttempts: number;
  diagnostics: { tMs: number; event: string }[];
  /** Windows only: the HID path of the paired board, to open with `transport_open` (#84). */
  hidPath?: string;
}

/** Events of an open `bt-hid` transport. Reports start with the report ID (PRT-21); clock is `native`. */
export type BtHidEvent =
  { type: 'report'; bytes: number[]; tUs: number } | { type: 'disconnected'; error?: NativeError };

/** What `transport_send` returns. */
export interface SendResult {
  method: 'WriteFile' | 'HidD_SetOutputReport' | 'l2cap';
}

const ERROR_KINDS = [
  'notImplemented',
  'invalidArgument',
  'storage',
  'bluetooth',
  'serial',
] as const;
const SERIAL_REMEDIES = ['plugInLink', 'closeOtherApp', 'replugLink'];

export function isNativeError(value: unknown): value is NativeError {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  const kind = candidate['kind'];
  if (
    typeof kind !== 'string' ||
    !(ERROR_KINDS as readonly string[]).includes(kind) ||
    typeof candidate['message'] !== 'string' ||
    !NATIVE_COMMANDS.includes(candidate['command'] as NativeCommand)
  ) {
    return false;
  }
  if (kind === 'serial') return SERIAL_REMEDIES.includes(candidate['remedy'] as string);
  return kind !== 'bluetooth' || isBluetoothRemedy(candidate['remedy']);
}

/** Calls a native command; rejects with a `NativeError` from the Rust side. */
export function callNative<T>(command: NativeCommand, args?: Record<string, unknown>): Promise<T> {
  return invoke<T>(command, args);
}
