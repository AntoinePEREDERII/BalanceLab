import type { SaveResult } from './recording.ts';

/**
 * Web build: hands the file to the browser's downloads. The page cannot know
 * whether the browser finished, so the recording store keeps its copy.
 */
export function downloadFile(bytes: Uint8Array, name: string): Promise<SaveResult> {
  const url = URL.createObjectURL(
    new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/x-ndjson' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Revoking at once can cancel the download in some browsers.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
  return Promise.resolve('saved');
}
