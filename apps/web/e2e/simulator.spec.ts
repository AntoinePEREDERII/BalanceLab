import { expect, test } from '@playwright/test';
import { openWith } from './fixtures.ts';

test.use({ locale: 'en-US' });

const kgOf = (text: string | null) => Number.parseFloat((text ?? '').replace(' kg', ''));

async function connectSimulator(page: import('@playwright/test').Page) {
  await openWith(page, { firstRunAccepted: true }, '#/connect');
  await page.getByRole('button', { name: 'Connect: Simulator' }).click();
  await expect(page.getByRole('region', { name: 'Board status' }).getByRole('status')).toHaveText(
    'Connected',
  );
  await page.getByRole('navigation').getByRole('link', { name: 'Measure', exact: true }).click();
}

test('the control panel shows the seed and restarts with a new one (#23)', async ({ page }) => {
  await connectSimulator(page);
  const panel = page.getByTestId('simulator-panel');
  await expect(panel.getByTestId('simulator-seed')).toHaveText(
    'Running: Demo: still 74 kg load, seed 1.',
  );
  await panel.getByLabel('Seed').fill('42');
  await panel.getByRole('button', { name: 'Restart with this seed' }).click();
  await expect(panel.getByTestId('simulator-seed')).toHaveText(
    'Running: Demo: still 74 kg load, seed 42.',
  );
  await expect(page.getByTestId('total-kg')).toHaveText('74.0 kg');
  await expect(panel.getByTestId('sim-mass-value')).toHaveText('74 kg');
});

test('a scenario changes the simulated board: simple weighing reaches 70 kg', async ({ page }) => {
  await connectSimulator(page);
  const panel = page.getByTestId('simulator-panel');
  await panel.getByLabel('Scenario').selectOption({ label: 'Simple weighing: 70 kg, eyes open' });
  await expect(panel.getByTestId('simulator-seed')).toContainText('Simple weighing');
  // The scenario steps on after 1 s over 0.8 s; noise is PRT-16-sized (simulated).
  await expect
    .poll(async () => kgOf(await page.getByTestId('total-kg').textContent()), { timeout: 8000 })
    .toBeGreaterThan(69);
  expect(kgOf(await page.getByTestId('total-kg').textContent())).toBeLessThan(71);
  // The scenario stepped on by itself: the step buttons follow it.
  await expect(panel.getByRole('button', { name: 'Step off', exact: true })).toBeEnabled();
  await expect(panel.getByRole('button', { name: 'Step on', exact: true })).toBeDisabled();
});

test('the front button and a dropped connection reach the screen', async ({ page }) => {
  await connectSimulator(page);
  const panel = page.getByTestId('simulator-panel');
  await expect(page.getByTestId('front-button')).toHaveText('Released');
  await panel.getByRole('button', { name: 'Press the front button' }).click();
  await expect(page.getByTestId('front-button')).toHaveText('Pressed');
  await expect(page.getByTestId('front-button')).toHaveText('Released');

  await panel.getByRole('button', { name: 'Drop the connection' }).click();
  await expect(page.getByText('Connection lost. Reconnecting…')).toBeVisible();
  await expect(page.locator('[data-quality]').first()).toHaveText(/Interrupted/);
  await expect(page.getByText('Connected', { exact: true })).toBeVisible({ timeout: 8000 });
});

test('the sliders and step buttons change the simulated board', async ({ page }) => {
  await connectSimulator(page);
  const panel = page.getByTestId('simulator-panel');
  const total = page.getByTestId('total-kg');

  await panel.getByLabel('Mass').fill('40');
  await expect.poll(async () => kgOf(await total.textContent())).toBeCloseTo(40, 0);

  await panel.getByLabel('COP offset x (+ right)').fill('100');
  const dot = page.getByTestId('cop-dot');
  await expect.poll(async () => Number(await dot.getAttribute('data-x-mm'))).toBeGreaterThan(95);

  await panel.getByLabel('Sensor noise').fill('10');
  await expect(panel.getByTestId('sim-noise-value')).toHaveText('10 counts');

  // PRT-20 (research): a byte below the empty bar flags the frames low-battery.
  await panel.getByLabel('Battery byte (PRT-20, research)').fill(String(0x65));
  await expect(page.locator('[data-quality]').first()).toHaveText(/Low battery/);

  await panel.getByRole('button', { name: 'Step off' }).click();
  await expect.poll(async () => kgOf(await total.textContent())).toBeLessThan(1);
  await expect(page.getByText('No centre of pressure: the load is too light.')).toBeVisible();
  await panel.getByRole('button', { name: 'Step on' }).click();
  await expect.poll(async () => kgOf(await total.textContent())).toBeGreaterThan(39);
});
