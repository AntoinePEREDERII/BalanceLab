import { describe, expect, it } from 'vitest';
import { BLUETOOTH_REMEDIES } from '@balancelab/ui';
import { isNativeError, NATIVE_COMMANDS } from './native.ts';

describe('native commands (spec §6.5)', () => {
  it('lists the commands of the spec, and the recording save dialog (#25)', () => {
    expect(NATIVE_COMMANDS).toEqual([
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
    ]);
  });

  it('recognises the not-implemented error serialised by Rust', () => {
    expect(
      isNativeError({
        kind: 'notImplemented',
        command: 'bt_scan',
        message: 'bt_scan is not implemented yet',
      }),
    ).toBe(true);
    expect(isNativeError({ kind: 'notImplemented', command: 'reboot', message: '' })).toBe(false);
    expect(isNativeError('boom')).toBe(false);
    expect(isNativeError(null)).toBe(false);
  });

  it('recognises the Link serial errors (issue #15)', () => {
    expect(
      isNativeError({
        kind: 'serial',
        command: 'transport_open',
        remedy: 'plugInLink',
        message: 'No such file or directory',
      }),
    ).toBe(true);
    expect(
      isNativeError({ kind: 'serial', command: 'transport_open', remedy: 'reboot', message: '' }),
    ).toBe(false);
  });

  it('recognises the Bluetooth and invalid-argument errors', () => {
    expect(
      isNativeError({
        kind: 'bluetooth',
        command: 'bt_pair',
        remedy: 'useLink',
        message: 'pairing timed out without a PIN request',
      }),
    ).toBe(true);
    expect(
      isNativeError({
        kind: 'bluetooth',
        command: 'bt_pair',
        remedy: 'useLink',
        message: 'pairing failed: board-not-found',
        failure: 'board-not-found',
        advice: ['press-sync-and-retry', 'use-link'],
      }),
    ).toBe(true);
    expect(
      isNativeError({ kind: 'bluetooth', command: 'bt_scan', remedy: 'reboot', message: '' }),
    ).toBe(false);
    expect(
      isNativeError({
        kind: 'invalidArgument',
        command: 'transport_send',
        message: 'x is not open',
      }),
    ).toBe(true);
  });

  it('shares the six remedy names of src-tauri/src/error.rs with the UI', () => {
    expect(BLUETOOTH_REMEDIES).toEqual([
      'enableSetting',
      'grantPermission',
      'turnBluetoothOn',
      'retryWithSync',
      'reconnect',
      'useLink',
    ]);
  });
});
