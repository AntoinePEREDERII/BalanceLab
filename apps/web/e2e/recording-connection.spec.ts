import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { openWith } from './fixtures.ts';

test.use({ locale: 'en-US' });

test('record from the start of the connection, save and replay (#126)', async ({
  page,
}, testInfo) => {
  await openWith(page, { firstRunAccepted: true }, '#/connect');
  const card = page.getByRole('region', { name: 'Recording' });
  await expect(card).toHaveCount(0);
  await page.getByLabel('Record from the start of the connection').check();
  await page.getByRole('button', { name: 'Connect: Simulator' }).click();
  await expect(card.getByRole('timer')).toHaveText('0:02');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.getByText(/^The next connection will not be recorded/)).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save the recording' }).click(),
  ]);
  const path = testInfo.outputPath('connection.blrec');
  await download.saveAs(path);
  const [first = '', ...rest] = (await readFile(path, 'utf8')).trim().split('\n');
  const header = JSON.parse(first) as { calibration: string | null };
  const records = rest.map((l) => JSON.parse(l) as { dir: string; hex: string });
  expect(header.calibration).toMatch(/^[0-9a-f]{48}$/);
  expect(records[0]?.dir).toBe('out');
  expect(records[0]?.hex).toMatch(/^15/); // PRT-24: the status request comes first
  expect(records.some((r) => r.dir === 'in' && r.hex.startsWith('21'))).toBe(true); // PRT-27

  await page.getByLabel('Recording (.blrec)').setInputFiles(path);
  await page.getByRole('button', { name: 'Connect: Replay' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Measure', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
  await expect(page.getByTestId('weighing-phase')).toHaveText('Stable');
  await expect(page.getByTestId('total-kg')).toHaveText(/^7[34]\.\d kg$/);
});
