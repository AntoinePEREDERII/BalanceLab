import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { choose, openWith, useBaselineFont } from './fixtures.ts';

const MENU_EN = [
  ['Home', '#/home'],
  ['Connection', '#/connect'],
  ['Measure', '#/measure'],
  ['Health/Physio', '#/health'],
  ['Games', '#/games'],
  ['Controller', '#/controller'],
  ['Lab', '#/lab'],
  ['Settings', '#/settings'],
  ['About', '#/about'],
] as const;

const MENU_FR = [
  'Accueil',
  'Connexion',
  'Mesure',
  'Santé/Kiné',
  'Jeux',
  'Manette',
  'Labo',
  'Réglages',
  'À propos',
];

test.use({ locale: 'en-US' });

test('every menu entry opens its screen', async ({ page }) => {
  await openWith(page, { firstRunAccepted: true, showLab: true });
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  await expect(menu.getByRole('link')).toHaveText(MENU_EN.map(([name]) => name));

  for (const [name, hash] of MENU_EN) {
    await menu.getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await expect(menu.getByRole('link', { name, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(new URL(page.url()).hash).toBe(hash);
  }

  // Back goes to the previous screen, like any web page.
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
});

test('the language switch translates the whole shell and persists', async ({ page }) => {
  await openWith(page, { firstRunAccepted: true, showLab: true }, '#/settings');
  await choose(page, 'Français');
  const menu = page.getByRole('navigation', { name: 'Menu principal' });
  await expect(menu.getByRole('link')).toHaveText(MENU_FR);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Réglages');

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Réglages');
  await choose(page, 'English');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
});

test('the theme follows the system until one is chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openWith(page, { firstRunAccepted: true }, '#/settings');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await choose(page, 'Light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'light' });
  await choose(page, 'System');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the web demo has no macOS Bluetooth direct option', async ({ page }) => {
  await openWith(page, { firstRunAccepted: true }, '#/settings');
  await expect(page.getByRole('switch', { name: 'Show the experimental Lab' })).toBeVisible();
  await expect(page.getByRole('switch', { name: /Bluetooth direct/ })).toHaveCount(0);
});

test('keyboard: skip link, menu and visible focus', async ({ page }) => {
  await openWith(page, { firstRunAccepted: true });
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();

  await page.keyboard.press('Tab');
  const home = page.getByRole('link', { name: 'Home', exact: true });
  await expect(home).toBeFocused();
  const outline = await home.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).toBe('solid');

  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Connection');

  await skip.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
});

test('reduced motion turns transitions off', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWith(page, { firstRunAccepted: true });
  const link = page.getByRole('link', { name: 'Measure', exact: true });
  const duration = await link.evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(Number.parseFloat(duration)).toBeLessThan(0.001);
});

for (const theme of ['light', 'dark'] as const) {
  for (const hash of ['#/home', '#/connect', '#/settings', '#/about']) {
    test(`no WCAG A/AA violation: ${hash} in ${theme}`, async ({ page }) => {
      await openWith(page, { firstRunAccepted: true, theme, showLab: true }, hash);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
}

test.describe('screenshot baselines', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  const cases = [
    { name: 'home-en-light', settings: { language: 'en', theme: 'light' }, hash: '#/home' },
    { name: 'settings-en-light', settings: { language: 'en', theme: 'light' }, hash: '#/settings' },
    { name: 'home-fr-dark', settings: { language: 'fr', theme: 'dark' }, hash: '#/home' },
    { name: 'settings-fr-dark', settings: { language: 'fr', theme: 'dark' }, hash: '#/settings' },
  ] as const;

  for (const { name, settings, hash } of cases) {
    test(name, async ({ page }) => {
      await openWith(page, { firstRunAccepted: true, ...settings }, hash);
      await useBaselineFont(page);
      await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
    });
  }
});
