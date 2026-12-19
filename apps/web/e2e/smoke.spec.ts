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

  await menu.getByRole('button', { name: 'Measure' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Measure');

  await menu.getByRole('button', { name: 'About' }).click();
  await expect(page.getByTestId('trademark-notice')).toHaveText(TRADEMARK_EN);

  // The choice persists: a reload goes straight to the menu.
  await page.reload();
  await expect(menu).toBeVisible();
});

test.describe('French browser', () => {
  test.use({ locale: 'fr-FR' });

  test('first run shows the French disclaimer', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('medical-disclaimer')).toHaveText(
      "BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.",
    );
  });
});
