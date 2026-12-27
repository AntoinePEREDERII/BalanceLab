import { openUrl } from '@tauri-apps/plugin-opener';

/**
 * Opens one of BalanceLab's web pages (web flasher, releases) in the system
 * browser: the app window cannot open tabs. The opener capability in
 * `src-tauri/capabilities/default.json` refuses any other address.
 */
export function openInBrowser(
  url: string,
  open: (url: string) => Promise<void> = openUrl,
  report: (error: unknown) => void = console.error,
): void {
  open(url).catch(report);
}
