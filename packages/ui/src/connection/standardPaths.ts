/**
 * The paths every shell can offer, built from the shared packages: the
 * simulator and replay are always there (spec §7.1). The shell says whether
 * the Link and Bluetooth direct are usable; their adapters come in later
 * issues, so until then they only carry an availability.
 */
import { SimTransport } from '@balancelab/simulator';
import { parseBlrec, ReplayTransport } from '@balancelab/transport';
import type { ConnectionPath, PathAvailability, PathId } from './paths.ts';
import { ConnectionProblemError } from './problems.ts';

export interface StandardPathsOptions {
  link: PathAvailability;
  bluetooth: PathAvailability;
  /** Simulator seed, so a demo or a test is reproducible. */
  seed?: number;
}

function notBuilt(id: PathId, availability: PathAvailability): ConnectionPath {
  return {
    id,
    availability,
    createTransport: () => {
      throw new ConnectionProblemError('unknown', `no ${id} adapter in this build`);
    },
  };
}

/** Reads a `.blrec` file (spec §6.8) into a replay transport. */
export async function replayFromFile(file: Blob | undefined): Promise<ReplayTransport> {
  if (file === undefined) throw new ConnectionProblemError('recording-invalid', 'no file chosen');
  const parsed = parseBlrec(await file.text());
  if (!parsed.ok) throw new ConnectionProblemError('recording-invalid', parsed.error.message);
  return new ReplayTransport(parsed.value);
}

export function standardPaths({
  link,
  bluetooth,
  seed = 1,
}: StandardPathsOptions): ConnectionPath[] {
  return [
    notBuilt('link', link),
    notBuilt('bluetooth', bluetooth),
    {
      id: 'simulator',
      availability: { available: true },
      createTransport: () => new SimTransport({ seed }),
    },
    {
      id: 'replay',
      availability: { available: true },
      needsFile: true,
      createTransport: replayFromFile,
    },
  ];
}
