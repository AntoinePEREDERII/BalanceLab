import { defineConfig } from 'vitest/config';

/** Core packages: CI fails when their line coverage drops below this (spec §12). */
const CORE_PACKAGES = ['protocol', 'device', 'signal', 'clinical', 'link-protocol'] as const;
const CORE_LINE_THRESHOLD = 90;

export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/*'],
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts', 'apps/*/src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.test-d.ts', '**/*.d.ts'],
      reporter: ['text', 'json-summary', 'html'],
      thresholds: Object.fromEntries(
        CORE_PACKAGES.map((name) => [`packages/${name}/src/**`, { lines: CORE_LINE_THRESHOLD }]),
      ),
    },
  },
});
