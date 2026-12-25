import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { openWith } from './fixtures.ts';

test.use({ locale: 'en-US' });

test('connects to the simulator, shows the board status, then disconnects (#21)', async ({
  page,
}) => {
  await openWith(page, { firstRunAccepted: true }, '#/connect');
  const status = page.getByRole('region', { name: 'Board status' });
  await expect(status.getByRole('status')).toHaveText('Not connected');

  // Spec §7.1 order; in this browser the Link and Bluetooth direct say why they are unavailable.
  await expect(page.getByRole('heading', { level: 3 })).toHaveText([
    'BalanceLab Link',
    'Bluetooth direct',
    'Simulator',
    'Replay',
  ]);
  await expect(page.getByRole('region', { name: 'Bluetooth direct' })).toContainText(
    'Available in the desktop app.',
  );

  await page.getByRole('button', { name: 'Connect: Simulator' }).click();
  await expect(status.getByRole('status')).toHaveText('Connected');
  await expect(status).toContainText('Simulator');
  await expect(status).toContainText('Battery');
  await expect(status).toContainText('OK');
  await expect(status).toContainText('Simulated data: no real board is connected.');
  expect(await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).toMatchObject({
    violations: [],
  });

  await status.getByRole('button', { name: 'Disconnect' }).click();
  await expect(status.getByRole('status')).toHaveText('Not connected');
});

test('an unreadable recording explains the problem and offers the simulator', async ({ page }) => {
  await openWith(page, { firstRunAccepted: true }, '#/connect');
  await page.getByLabel('Recording (.blrec)').setInputFiles({
    name: 'broken.blrec',
    mimeType: 'application/x-ndjson',
    buffer: Buffer.from('not a recording'),
  });
  await page.getByRole('button', { name: 'Connect: Replay' }).click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('This recording cannot be read');
  await alert.getByRole('button', { name: 'Use the simulator' }).click();
  await expect(page.getByRole('region', { name: 'Board status' }).getByRole('status')).toHaveText(
    'Connected',
  );
  await expect(page.getByRole('alert')).toHaveCount(0);
});
