import { describe, expect, it } from 'vitest';
import { platformFromUserAgent } from './platform.ts';

describe('platformFromUserAgent', () => {
  it('recognises the three desktop webviews', () => {
    // WKWebView (macOS), WebView2 (Windows), WebKitGTK (Linux).
    expect(
      platformFromUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)',
      ),
    ).toBe('macos');
    expect(
      platformFromUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
      ),
    ).toBe('windows');
    expect(
      platformFromUserAgent(
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
      ),
    ).toBe('linux');
  });

  it('falls back to linux for an unknown agent, so no macOS-only option appears', () => {
    expect(platformFromUserAgent('')).toBe('linux');
  });
});
