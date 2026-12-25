import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Web flasher page (issue #17). The build under test carries no firmware, so the
 * tests serve a stand-in manifest and info file. Nothing is flashed.
 */
const INFO = {
  version: '0.1.0',
  commit: 'abc1234',
  image: 'balancelab-link-esp32.bin',
  size: 704_992,
  sha256: 'c422ca047ee7655f8da0d8122f36962d4903e78401fc030430b7b31dbc5508c3',
};

async function serveFirmware(page: Page): Promise<void> {
  await page.route('**/firmware/info.json', (route) => route.fulfill({ json: INFO }));
}

test.use({ locale: 'en-US' });

test('offers Install with the ESP32 manifest', async ({ page }) => {
  await serveFirmware(page);
  await page.goto('/flasher.html');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Install the BalanceLab Link firmware',
  );
  await expect(page.getByTestId('firmware-version')).toHaveText('Firmware 0.1.0');
  const installer = page.locator('esp-web-install-button');
  await expect(installer).toHaveAttribute('manifest', 'firmware/manifest.json');
  // Chromium has Web Serial, so ESP Web Tools shows our button, not the unsupported text.
  await expect(installer).toHaveAttribute('install-supported', '');
  await expect(page.getByRole('button', { name: 'Install' })).toBeVisible();
  await expect(page.getByText(`SHA-256 ${INFO.sha256}`)).toBeVisible();
  await expect(page.getByText('original ESP32 board', { exact: false })).toBeVisible();
  await expect(page.getByTestId('trademark-notice')).toHaveText(
    'BalanceLab is not affiliated with, endorsed or sponsored by Nintendo. Wii and Wii Balance Board are trademarks of Nintendo.',
  );
});

test('says so when the build carries no firmware', async ({ page }) => {
  await page.goto('/flasher.html');
  await expect(page.getByTestId('install')).toContainText('No firmware is published');
  await expect(page.locator('esp-web-install-button')).toHaveCount(0);
});

test('explains the browser limit where Web Serial is missing', async ({ page }) => {
  await page.addInitScript(() => {
    // As in Firefox or Safari: no Web Serial and no WebUSB.
    const proto = Navigator.prototype as unknown as { serial?: unknown; usb?: unknown };
    delete proto.serial;
    delete proto.usb;
  });
  await serveFirmware(page);
  await page.goto('/flasher.html');
  await expect(page.getByText('This browser cannot write to a USB serial port.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Install' })).toBeHidden();
});

test.describe('French browser', () => {
  test.use({ locale: 'fr-FR' });

  test('shows the page in French, and switches to English', async ({ page }) => {
    await serveFirmware(page);
    await page.goto('/flasher.html');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Installer le firmware du BalanceLab Link',
    );
    await expect(page.getByRole('button', { name: 'Installer' })).toBeVisible();
    await expect(page.getByTestId('medical-disclaimer')).toHaveText(
      "BalanceLab n'est pas un dispositif médical. C'est un outil d'aide à l'évaluation et à la rééducation ; il ne fournit aucun diagnostic.",
    );
    await page.getByRole('link', { name: 'English' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Install the BalanceLab Link firmware',
    );
  });
});

test('works under the GitHub Pages sub-path', async ({ page }) => {
  const outside: string[] = [];
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/BalanceLab/')) {
      outside.push(url.pathname);
      await route.abort();
      return;
    }
    if (url.pathname === '/BalanceLab/firmware/info.json') {
      await route.fulfill({ json: INFO });
      return;
    }
    url.pathname = url.pathname.slice('/BalanceLab'.length);
    await route.fulfill({ response: await route.fetch({ url: url.href }) });
  });
  await page.goto('/BalanceLab/flasher.html');
  await expect(page.getByRole('button', { name: 'Install' })).toBeVisible();
  expect(outside).toEqual([]);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`no WCAG A/AA violation in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await serveFirmware(page);
    await page.goto('/flasher.html');
    await expect(page.getByRole('button', { name: 'Install' })).toBeVisible();
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(results.violations).toEqual([]);
  });
}
