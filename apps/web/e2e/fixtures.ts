import { expect, type Page } from '@playwright/test';

/** Same keys as packages/ui/src/settings.ts. */
export interface StoredSettings {
  firstRunAccepted?: boolean;
  language?: 'en' | 'fr';
  theme?: 'system' | 'light' | 'dark';
  showLab?: boolean;
  showDiagnostics?: boolean;
}

/** Starts the app with these settings already stored, as after a previous visit. */
export async function openWith(page: Page, settings: StoredSettings, hash = '') {
  await page.addInitScript((value) => {
    if (sessionStorage.getItem('bl-e2e-seeded') === null) {
      localStorage.setItem('balancelab.ui.settings.v1', value);
      sessionStorage.setItem('bl-e2e-seeded', '1');
    }
  }, JSON.stringify(settings));
  await page.goto(`/${hash}`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/**
 * Screenshot baselines must not depend on the fonts of the machine: CI and
 * cloud sessions ship different ones. DejaVu Sans is on both, so the
 * baseline pages use it; the product itself keeps the system font stack.
 */
export async function useBaselineFont(page: Page) {
  await page.addStyleTag({ content: "*{font-family:'DejaVu Sans',sans-serif !important}" });
}

/**
 * Picks an option of a SegmentedControl the way a person does: by its
 * visible label (the radio itself is visually hidden).
 */
export async function choose(page: Page, label: string) {
  const radio = page.getByRole('radio', { name: label });
  await page.locator('label', { has: radio }).click();
  await expect(radio).toBeChecked();
}
