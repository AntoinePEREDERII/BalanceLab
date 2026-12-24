#!/usr/bin/env node
/** Entry point: `node packages/simulator/src/cli/virtual-link.ts --help`. */
import { realScheduler } from '@balancelab/transport';
import { parseVirtualLinkArgs, startVirtualLink, USAGE, UsageError } from './virtual-link-cli.ts';

try {
  const options = parseVirtualLinkArgs(process.argv.slice(2));
  if (options === null) {
    process.stderr.write(`${USAGE}\n`);
  } else {
    const link = startVirtualLink(
      options,
      {
        onInput: (listener) =>
          process.stdin.on('data', (chunk: Buffer) => {
            listener(chunk);
          }),
        write: (bytes) => process.stdout.write(bytes),
      },
      realScheduler,
    );
    const quit = () => {
      link.shutdown();
      process.exit(0);
    };
    process.stdin.on('end', quit);
    process.on('SIGTERM', quit);
    process.on('SIGINT', quit);
  }
} catch (e) {
  if (!(e instanceof UsageError)) throw e;
  process.stderr.write(`virtual-link: ${e.message}\n${USAGE}\n`);
  process.exitCode = 2;
}
