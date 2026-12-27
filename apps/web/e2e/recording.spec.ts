import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { choose, openWith } from './fixtures.ts';

test.use({ locale: 'en-US' });

/** Every total shown, as numbers. The demo load is fixed, so it stays 74 kg. */
const totalKg = async (page: Page) =>
  Number.parseFloat((await page.getByTestId('total-kg').textContent()) ?? '');

test('record, save, reopen and replay a session (#25)', async ({ page }, testInfo) => {
  await openWith(page, { firstRunAccepted: true }, '#/connect');
  await page.getByRole('button', { name: 'Connect: Simulator' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Measure', exact: true }).click();
  await expect(page.getByTestId('weighing-phase')).toHaveText('Stable');
  const live = await totalKg(page);
  const card = page.getByRole('region', { name: 'Recording' });

  await page.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(card.getByRole('timer')).toHaveText('0:02');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(card.getByRole('status')).toHaveText('Not saved yet');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save the recording' }).click(),
  ]);
  await expect(card.getByRole('status')).toHaveText('Saved');
  expect(download.suggestedFilename()).toMatch(/^balancelab-[\dTZ-]+\.blrec$/);
  const path = testInfo.outputPath('session.blrec');
  await download.saveAs(path);

  const [first = '', ...records] = (await readFile(path, 'utf8')).trim().split('\n');
  const header = JSON.parse(first) as Record<string, unknown>;
  expect(header).toMatchObject({ format: 'blrec', version: 1, transport: 'sim' });
  expect(header).not.toHaveProperty('interrupted');
  expect(first).not.toContain('address');
  expect(records.length).toBeGreaterThan(50);

  await page.getByRole('navigation').getByRole('link', { name: 'Connection' }).click();
  await page.getByLabel('Recording (.blrec)').setInputFiles(path);
  await page.getByRole('button', { name: 'Connect: Replay' }).click();
  await page.getByRole('navigation').getByRole('link', { name: 'Measure', exact: true }).click();
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await choose(page, '4×');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible();
  expect(await totalKg(page)).toBe(live);
  await expect(page.getByTestId('weighing-phase')).toHaveText('Stable');
  await expect(page.getByText('Simulated data', { exact: true })).toBeVisible();

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(results.violations).toEqual([]);

  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
});
