import { defineConfig, devices } from '@playwright/test';

/**
 * Smoke tests on the production web build (spec §12).
 * Run with traces off: `pnpm e2e -- --trace off`.
 * BL_CHROMIUM_PATH points Playwright at a preinstalled Chromium when the
 * matching browser cannot be downloaded (cloud sessions).
 */
const executablePath = process.env['BL_CHROMIUM_PATH'];

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: process.env['CI'] !== undefined,
  retries: 0,
  // Baselines are updated on purpose only: `pnpm e2e -- --trace off --update-snapshots`.
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
  expect: {
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled' },
  },
  reporter: process.env['CI'] === undefined ? 'list' : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4173',
    // Traces stay off unless a run asks for them (.claude/rules/testing.md).
    trace: 'off',
    ...(executablePath === undefined ? {} : { launchOptions: { executablePath } }),
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'pnpm build && pnpm preview',
    url: 'http://localhost:4173',
    reuseExistingServer: process.env['CI'] === undefined,
    timeout: 120_000,
  },
});
