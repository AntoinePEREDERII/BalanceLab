// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/node_modules/', '**/dist/', '**/coverage/', '**/target/', 'docs/', 'tools/'],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    // The Link codec also runs in the browser (Web Serial): no Node API outside its tests.
    files: ['packages/link-protocol/src/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['node:*'], message: 'The codec also runs in the browser.' }] },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'process', message: 'The codec also runs in the browser.' },
        { name: 'Buffer', message: 'The codec also runs in the browser.' },
      ],
    },
  },
  {
    // The simulator also runs in the browser (web demo, SimTransport in the UI): no Node API
    // outside the CLI entry point and the tests.
    files: ['packages/simulator/src/**/*.ts'],
    ignores: ['**/*.test.ts', 'packages/simulator/src/cli/virtual-link.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['node:*'], message: 'The simulator also runs in the browser.' }] },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'process', message: 'The simulator also runs in the browser.' },
        { name: 'Buffer', message: 'The simulator also runs in the browser.' },
      ],
    },
  },
  prettier,
);
