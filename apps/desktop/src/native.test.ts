import { describe, expect, it } from 'vitest';
import { isNativeError, NATIVE_COMMANDS } from './native.ts';

describe('native commands (spec §6.5)', () => {
  it('lists the eight commands of the spec', () => {
    expect(NATIVE_COMMANDS).toEqual([
      'transport_list',
      'transport_open',
      'transport_send',
      'transport_close',
      'bt_scan',
      'bt_pair',
      'input_start',
      'input_stop',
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
});
