import type { SaveResult } from '@balancelab/ui';
import { callNative, type NativeCommand } from './native.ts';

type Call = (command: NativeCommand, args: Record<string, unknown>) => Promise<boolean>;

/** Opens the system save dialog and writes the recording. Rejects on a storage error. */
export async function saveRecording(
  bytes: Uint8Array,
  name: string,
  call: Call = callNative<boolean>,
): Promise<SaveResult> {
  // `.blrec` is UTF-8 text: a string crosses the bridge much faster than a list of numbers.
  const text = new TextDecoder().decode(bytes);
  return (await call('recording_save', { name, text })) ? 'saved' : 'cancelled';
}
