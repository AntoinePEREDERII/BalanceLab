/**
 * The paths every shell can offer, built from the shared packages: the
 * simulator and replay are always there (spec §7.1). The shell says whether
 * the Link and Bluetooth direct are usable. It passes an availability only, or,
 * for the Link, a whole path such as {@link webSerialLink}.
 */
import type { Quad } from '@balancelab/protocol';
import { SimTransport } from '@balancelab/simulator';
import {
  createTauriLinkPort,
  createWebSerialPort,
  decodeBlrec,
  LinkTransport,
  listTauriSerialPorts,
  ReplayTransport,
  requestLinkPort,
  type Scheduler,
  type TauriSerialApi,
  type WebSerialLike,
} from '@balancelab/transport';
import type { ConnectionPath, PathAvailability, PathChoice, PathId } from './paths.ts';
import { ConnectionProblemError, errorText } from './problems.ts';
import type { SimulatorController } from '../simulator/simulatorController.ts';

export interface StandardPathsOptions {
  /** An availability alone, or the shell's Link path with its adapter. */
  link: PathAvailability | ConnectionPath;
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

/** Reads a `.blrec` file, gzipped or not (spec §6.8) into a replay transport. */
export async function replayFromFile(file: Blob | undefined): Promise<ReplayTransport> {
  if (file === undefined) throw new ConnectionProblemError('recording-invalid', 'no file chosen');
  const parsed = await decodeBlrec(new Uint8Array(await file.arrayBuffer()));
  if (!parsed.ok) throw new ConnectionProblemError('recording-invalid', parsed.error.message);
  return new ReplayTransport(parsed.value);
}

/**
 * The Link over Web Serial (Chrome, Edge; spec §7.4). Connecting asks the
 * browser for a port, known Link bridges first. With no board address, the
 * Link transport waits for a paired board to connect (docs/link/transports.md).
 * Pass `navigator.serial`, or undefined where the browser has none.
 */
export function webSerialLink(serial: WebSerialLike | undefined): ConnectionPath {
  if (serial === undefined) {
    return notBuilt('link', { available: false, reason: 'browser-unsupported' });
  }
  return {
    id: 'link',
    availability: { available: true },
    createTransport: async () => {
      const port = await requestLinkPort(serial).catch((cause: unknown) => {
        // The person closed the picker, or no port is there to pick.
        throw new ConnectionProblemError(
          'link-not-found',
          `no serial port chosen: ${cause instanceof Error ? cause.message : String(cause)}`,
        );
      });
      return new LinkTransport({ kind: 'link-webserial', port: createWebSerialPort(port) });
    },
  };
}

/**
 * The Link over the desktop app's serial commands (#15, #117). The person picks
 * the port; known USB-to-UART bridges come first and are marked as likely Links.
 * Without a choice, the first bridge is used, then the first port.
 */
export function tauriSerialLink(
  api: TauriSerialApi,
  options: { scheduler?: Scheduler } = {},
): ConnectionPath {
  return {
    id: 'link',
    availability: { available: true },
    listChoices: async () =>
      (await listTauriSerialPorts(api)).map((p): PathChoice => ({
        id: p.id,
        // Windows names often say the chip already: "USB-SERIAL CH340 (COM5)".
        label:
          p.bridge === undefined || p.label.includes(p.bridge)
            ? p.label
            : `${p.label} (${p.bridge})`,
        ...(p.bridge === undefined ? {} : { recommended: true }),
      })),
    createTransport: async (_file, choice) => {
      let path = choice;
      if (path === undefined) {
        // A failed list is not "no port": keep its reason for the diagnostics.
        const ports = await listTauriSerialPorts(api).catch((cause: unknown) => {
          throw new ConnectionProblemError(
            'link-not-found',
            `could not list the serial ports: ${errorText(cause)}`,
          );
        });
        path = (ports.find((p) => p.bridge !== undefined) ?? ports[0])?.id;
      }
      if (path === undefined) {
        throw new ConnectionProblemError('link-not-found', 'no serial port on this computer');
      }
      return new LinkTransport({
        kind: 'link-serial',
        port: createTauriLinkPort(api, path),
        ...(options.scheduler === undefined ? {} : { scheduler: options.scheduler }),
      });
    },
  };
}

export function standardPaths({
  link,
  bluetooth,
  seed = 1,
  simulatorLoadKg = SIMULATOR_DEMO_LOAD_KG,
  simulator,
}: StandardPathsOptions): ConnectionPath[] {
  return [
    'id' in link ? link : notBuilt('link', link),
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
