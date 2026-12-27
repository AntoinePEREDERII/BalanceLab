import { describe, expect, it, vi } from 'vitest';
import { openInBrowser } from './external.ts';

describe('openInBrowser', () => {
  it('hands the address to the system opener', () => {
    const open = vi.fn<(url: string) => Promise<void>>(() => Promise.resolve());
    openInBrowser('https://antoineperederii.github.io/BalanceLab/flasher.html?lang=en', open);
    expect(open).toHaveBeenCalledWith(
      'https://antoineperederii.github.io/BalanceLab/flasher.html?lang=en',
    );
  });

  it('reports a refused address instead of throwing', async () => {
    const refused = new Error('not allowed by the opener scope');
    const report = vi.fn();
    openInBrowser('https://example.org/', () => Promise.reject(refused), report);
    await Promise.resolve();
    await Promise.resolve();
    expect(report).toHaveBeenCalledWith(refused);
  });
});
