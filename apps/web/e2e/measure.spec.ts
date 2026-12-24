import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { openWith } from './fixtures.ts';

test.use({ locale: 'en-US' });

/**
 * The web demo's simulator runs a still synthetic body (seed 1): 74 kg with
 * its centre of pressure held at x = -12 mm, y = +3 mm (SIMULATOR_DEMO_BODY
 * in packages/ui). The COP is computed back from the simulated reports by
 * packages/device (spec §6.4), so it checks the whole chain.
 */
const EXPECTED_X = -12;
const EXPECTED_Y = 3;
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
  let sum = 0;
  for (const sensor of ['frontLeft', 'frontRight', 'backLeft', 'backRight']) {
    sum += kgOf(await page.getByTestId(`sensor-${sensor}`).textContent());
  }
  expect(Math.abs(sum - 74)).toBeLessThan(4 * KG_TOLERANCE);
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
