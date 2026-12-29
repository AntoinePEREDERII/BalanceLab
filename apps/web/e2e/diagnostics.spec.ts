import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { openWith } from './fixtures.ts';

test.use({ locale: 'en-US' });

/**
 * #44: the Diagnostics screen for the hardware day, on the web demo's
 * simulator (seed 1). All values are simulated.
 */
test('the Diagnostics screen is hidden until the developer setting is on', async ({ page }) => {
  await openWith(page, { firstRunAccepted: true }, '#/diagnostics');
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  await expect(menu.getByRole('link', { name: 'Diagnostics' })).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home');

  await page.goto('/#/settings');
  await page.getByRole('switch', { name: 'Developer: show the Diagnostics screen' }).check();
  await menu.getByRole('link', { name: 'Diagnostics' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Diagnostics');
});

test('switching the mode changes the reports the virtual board sends (PRT-09)', async ({
  page,
}) => {
  await openWith(page, { firstRunAccepted: true, showDiagnostics: true }, '#/diagnostics');
  await expect(page.getByTestId('diag-report-id')).toHaveText('0x34');
  await expect(page.getByTestId('diag-battery-byte')).toHaveText(/^0x[0-9A-F]{2}$/);
  await expect(page.getByTestId('diag-extension-id')).toHaveText(/04 02$/);

  await page.locator('label', { hasText: '0x32: 8 extension bytes' }).click();
  await expect(page.getByTestId('diag-report-id')).toHaveText('0x32');
  await expect(page.getByTestId('diag-battery-byte')).toHaveText('Not in this mode');
  await expect(page.getByTestId('diag-temperature-byte')).toHaveText('Not in this mode');

  await page.locator('label', { hasText: '0x34: 19 extension bytes' }).click();
  await expect(page.getByTestId('diag-report-id')).toHaveText('0x34');
  await expect(page.getByTestId('diag-battery-byte')).toHaveText(/^0x[0-9A-F]{2}$/);
});

test('a status report can be requested', async ({ page }) => {
  await openWith(page, { firstRunAccepted: true, showDiagnostics: true }, '#/diagnostics');
  await expect(page.getByTestId('diag-status-battery')).toHaveText(/^battery 0x/);
  await page.getByRole('button', { name: 'Request a status report' }).click();
  await expect(page.getByTestId('diag-status-battery')).toHaveText(
    /^battery 0x[0-9A-F]{2}, low flag: (yes|no)$/,
  );
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the Diagnostics screen has no accessibility violations', async ({ page }) => {
  await openWith(page, { firstRunAccepted: true, showDiagnostics: true }, '#/diagnostics');
  await expect(page.getByTestId('diag-report-id')).toHaveText('0x34');
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});
