import { expect, test } from '@playwright/test';

const MEDICAL_EN =
  'BalanceLab is not a medical device. It is a support tool for assessment and rehabilitation and does not provide any diagnosis.';
const TRADEMARK_EN =
  'BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.';

test.use({ locale: 'en-US' });

test('first run shows the disclaimer, then the menu works', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('medical-disclaimer')).toHaveText(MEDICAL_EN);

  await page.getByRole('button', { name: 'I understand' }).click();
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  await expect(menu).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Home');

  // The demo runs on the simulator without a click on Connect (#16), and says so.
  await menu.getByRole('link', { name: 'Measure' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Measure');
  await expect(page.getByTestId('total-kg')).toHaveText('74.0 kg');
  await expect(page.getByText('Simulated data', { exact: true })).toBeVisible();

  await menu.getByRole('link', { name: 'About' }).click();
  await expect(page.getByTestId('trademark-notice')).toHaveText(TRADEMARK_EN);

  // The choice persists: a reload goes straight to the menu.
  await page.reload();
  await expect(menu).toBeVisible();
});

test.describe('French browser', () => {
  test.use({ locale: 'fr-FR' });

  test('first run shows the French notices', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('medical-disclaimer')).toHaveText(
      "BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.",
    );
    await expect(page.getByTestId('trademark-notice')).toHaveText(
      "BalanceLab n'est ni affilié à Nintendo, ni approuvé ou sponsorisé par Nintendo. Wii et Wii Balance Board sont des marques de Nintendo.",
    );
  });
});

test('the web demo shows both notices from the first page on', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('medical-disclaimer')).toHaveText(MEDICAL_EN);
  await expect(page.getByTestId('trademark-notice')).toHaveText(TRADEMARK_EN);

  await page.getByRole('button', { name: 'I understand' }).click();
  const footer = page.getByRole('contentinfo');
  await expect(footer).toContainText(MEDICAL_EN);
  await expect(footer).toContainText(TRADEMARK_EN);
});

test('the build works under the GitHub Pages sub-path', async ({ page }) => {
  // GitHub Pages serves the site under /BalanceLab/. Serve the build there, and
  // refuse every request outside it, as an absolute asset path would make.
  const outside: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/BalanceLab/')) {
      outside.push(url.pathname);
      await route.abort();
      return;
    }
    url.pathname = url.pathname.slice('/BalanceLab'.length);
    await route.fulfill({ response: await route.fetch({ url: url.href }) });
  });

  await page.goto('/BalanceLab/');
  await page.getByRole('button', { name: 'I understand' }).click();
  await page.getByRole('link', { name: 'Measure', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Measure');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Measure');
  expect(outside).toEqual([]);
});
