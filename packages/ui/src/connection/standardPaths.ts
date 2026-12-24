/**
 * The paths every shell can offer, built from the shared packages: the
 * simulator and replay are always there (spec §7.1). The shell says whether
 * the Link and Bluetooth direct are usable; their adapters come in later
 * issues, so until then they only carry an availability.
 */
import type { Quad } from '@balancelab/protocol';
import { SimTransport } from '@balancelab/simulator';
import { parseBlrec, ReplayTransport } from '@balancelab/transport';
import type { ConnectionPath, PathAvailability, PathId } from './paths.ts';
import { ConnectionProblemError } from './problems.ts';
import type { SimulatorController } from '../simulator/simulatorController.ts';

export interface StandardPathsOptions {
  link: PathAvailability;
  bluetooth: PathAvailability;
  /** Simulator seed, so a demo or a test is reproducible. */
  seed?: number;
  /** Static load on the virtual board, kg per sensor (TR, BR, TL, BL). Default: the demo load. */
  simulatorLoadKg?: Quad<number>;
  /** When given, the simulator path runs its scenario and seed (control panel, #23). */
  simulator?: SimulatorController;
}

/**
 * Synthetic demo load: 74 kg, slightly to the left and to the front, so the
 * Measure screen shows something. Not a recording of a person. The body
 * model of the simulator (#8) will replace it with a moving scenario.
 */
export const SIMULATOR_DEMO_LOAD_KG: Quad<number> = [18, 17, 20, 19];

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
  simulatorLoadKg = SIMULATOR_DEMO_LOAD_KG,
  simulator,
}: StandardPathsOptions): ConnectionPath[] {
  return [
    notBuilt('link', link),
    notBuilt('bluetooth', bluetooth),
    simulator?.path ?? {
      id: 'simulator',
      availability: { available: true },
      createTransport: () => {
        const sim = new SimTransport({ seed });
        sim.board.setLoad(simulatorLoadKg);
        return sim;
      },
    },
    {
      id: 'replay',
      availability: { available: true },
      needsFile: true,
      createTransport: replayFromFile,
    },
  ];
}
