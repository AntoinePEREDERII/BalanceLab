import { describe, expect, it, vi } from 'vitest';
import { saveRecording } from './saveRecording.ts';

const bytes = new TextEncoder().encode('{"format":"blrec"}\n');

describe('saveRecording (REC-01)', () => {
  it('sends the text and the suggested name to the save dialog', async () => {
    const call = vi.fn(() => Promise.resolve(true));
    await expect(saveRecording(bytes, 'a.blrec', call)).resolves.toBe('saved');
    expect(call).toHaveBeenCalledWith('recording_save', {
      name: 'a.blrec',
      text: '{"format":"blrec"}\n',
    });
  });

  it('tells a cancelled dialog from a storage error', async () => {
    await expect(saveRecording(bytes, 'a', () => Promise.resolve(false))).resolves.toBe(
      'cancelled',
    );
    const error = { kind: 'storage', command: 'recording_save', message: 'disk full' };
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- as Tauri rejects
    await expect(saveRecording(bytes, 'a', () => Promise.reject(error))).rejects.toBe(error);
  });
});
