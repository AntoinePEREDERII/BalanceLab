// Runs Playwright, dropping the bare `--` that `pnpm e2e -- --trace off`
// forwards: Playwright would otherwise ignore every argument after it.
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
if (args[0] === '--') args.shift();

const result = spawnSync('playwright', ['test', ...args], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
process.exit(result.status ?? 1);
