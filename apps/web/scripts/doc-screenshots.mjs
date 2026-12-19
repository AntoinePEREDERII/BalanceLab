// Writes the PR and docs screenshots (scale 2) of the shell to an output folder.
// Usage: pnpm --filter @balancelab/web build && pnpm --filter @balancelab/web preview &
//        node apps/web/scripts/doc-screenshots.mjs docs/screenshots/m0-design-system
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const outDir = process.argv[2] ?? 'screenshots';
const baseURL = process.env['BL_BASE_URL'] ?? 'http://localhost:4173';
const executablePath = process.env['BL_CHROMIUM_PATH'];
mkdirSync(outDir, { recursive: true });

const shots = [];
for (const language of ['en', 'fr']) {
  for (const theme of ['light', 'dark']) {
    for (const screen of ['home', 'settings', 'about']) shots.push({ language, theme, screen });
  }
}

const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath });
for (const { language, theme, screen } of shots) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 2,
    locale: language === 'fr' ? 'fr-FR' : 'en-US',
  });
  const page = await context.newPage();
  await page.addInitScript(
    (value) => {
      localStorage.setItem('balancelab.ui.settings.v1', value);
    },
    JSON.stringify({ firstRunAccepted: true, language, theme }),
  );
  await page.goto(`${baseURL}/#/${screen}`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.screenshot({ path: join(outDir, `${screen}-${language}-${theme}.png`) });
  await context.close();
}
await browser.close();
