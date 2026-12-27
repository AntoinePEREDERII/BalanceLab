import { expect, test, type Page } from '@playwright/test';
import { openWith } from './fixtures.ts';

/**
 * Phone width (#129): no screen may be wider than the viewport. An iPhone in
 * portrait is 390 CSS px wide; 360 covers the narrower Android phones.
 */
const SCREENS = [
  '#/home',
  '#/connect',
  '#/measure',
  '#/health',
  '#/games',
  '#/controller',
  '#/lab',
  '#/settings',
  '#/about',
] as const;

test.use({ locale: 'en-US', hasTouch: true, isMobile: true });

/** The elements whose right edge passes the viewport, for a readable failure. */
async function overflowing(page: Page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    const found: string[] = [];
    for (const el of document.querySelectorAll('body *')) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.right <= width + 0.5) continue;
      // Content inside a scrolling box is fine: the box itself is checked.
      let parent = el.parentElement;
      let clipped = false;
      while (parent !== null && parent !== document.body) {
        const { overflowX } = getComputedStyle(parent);
        if (overflowX === 'auto' || overflowX === 'scroll' || overflowX === 'hidden') {
          clipped = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (clipped) continue;
      const id = el.getAttribute('data-testid') ?? el.id;
      found.push(
        `${el.tagName.toLowerCase()}${id === '' ? '' : `#${id}`} right=${String(Math.round(box.right))}`,
      );
    }
    return { width, scrollWidth: document.documentElement.scrollWidth, found: found.slice(0, 10) };
  });
}

for (const width of [390, 360]) {
  test.describe(`at ${String(width)} px`, () => {
    test.use({ viewport: { width, height: 844 } });

    for (const hash of SCREENS) {
      test(`${hash} fits the screen`, async ({ page }) => {
        await openWith(page, { firstRunAccepted: true, showLab: true }, hash);
        if (hash === '#/measure') await expect(page.getByTestId('total-kg')).toHaveText(/\d/);
        const result = await overflowing(page);
        expect(result.found).toEqual([]);
        expect(result.scrollWidth).toBeLessThanOrEqual(result.width);
      });
    }
  });
}
