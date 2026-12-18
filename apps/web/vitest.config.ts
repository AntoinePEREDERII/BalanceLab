import { configDefaults, defineProject } from 'vitest/config';

// Playwright owns e2e/; Vitest skips it.
export default defineProject({
  test: {
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
