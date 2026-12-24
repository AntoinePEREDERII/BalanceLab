import type { Platform } from '@balancelab/ui';

/**
 * The OS of the desktop app, from its webview's user agent. Only options
 * that exist on one OS use it, such as Bluetooth direct on macOS (#58).
 */
export function platformFromUserAgent(userAgent: string): Exclude<Platform, 'web'> {
  if (userAgent.includes('Macintosh') || userAgent.includes('Mac OS X')) return 'macos';
  if (userAgent.includes('Windows')) return 'windows';
  return 'linux';
}
