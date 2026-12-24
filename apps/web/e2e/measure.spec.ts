import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { openWith } from './fixtures.ts';

test.use({ locale: 'en-US' });

/**
 * The web demo's simulator carries a fixed synthetic load (seed 1):
 * TR 18, BR 17, TL 20, BL 19 kg (SIMULATOR_DEMO_LOAD_KG in packages/ui).
 * Expected COP by spec §6.4 with PRT-17's L = 433 mm, W = 228 mm.
 */
const LOAD = { frontRight: 18, backRight: 17, frontLeft: 20, backLeft: 19 };
const EXPECTED_X = (216.5 * (18 + 17 - 20 - 19)) / 74;
const EXPECTED_Y = (114 * (18 + 20 - 17 - 19)) / 74;
/** The default profile has no sensor noise; the tolerance covers display rounding to 0.1 kg. */
const KG_TOLERANCE = 0.051;

const kgOf = (text: string | null) => Number.parseFloat((text ?? '').replace(' kg', ''));

test('Measure shows the live values of the simulator (#22)', async ({ page }) => {
  await openWith(page, { firstRunAccepted: true }, '#/measure');
  await expect(page.getByRole('heading', { name: 'No board connected' })).toBeVisible();
  await page.getByRole('link', { name: 'Open Connection' }).click();
  await page.getByRole('button', { name: 'Connect: Simulator' }).click();
  await expect(page.getByRole('region', { name: 'Board status' }).getByRole('status')).toHaveText(
    'Connected',
  );
  await page.getByRole('navigation').getByRole('link', { name: 'Measure', exact: true }).click();

  const total = page.getByTestId('total-kg');
  await expect(total).toHaveText(/kg$/);
  expect(Math.abs(kgOf(await total.textContent()) - 74)).toBeLessThan(KG_TOLERANCE);
  for (const [sensor, kg] of Object.entries(LOAD)) {
    const value = kgOf(await page.getByTestId(`sensor-${sensor}`).textContent());
    expect(Math.abs(value - kg), sensor).toBeLessThan(KG_TOLERANCE);
  }
  const dot = page.getByTestId('cop-dot');
  expect(Math.abs(Number(await dot.getAttribute('data-x-mm')) - EXPECTED_X)).toBeLessThan(0.5);
  expect(Math.abs(Number(await dot.getAttribute('data-y-mm')) - EXPECTED_Y)).toBeLessThan(0.5);
  await expect(page.getByTestId('cop-trail')).toBeAttached();

  // Every result with its quality flag; simulated data is labelled.
  await expect(page.locator('[data-quality]')).toHaveText(
    ['Complete', 'Complete', 'Complete'].map((t) => new RegExp(t)),
  );
  await expect(page.getByText('Simulated data', { exact: true })).toBeVisible();
  await expect(page.getByTestId('packet-loss')).toHaveText(/%$/);

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);
});
