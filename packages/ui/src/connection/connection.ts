/**
 * The connection store: picks a path, runs a BoardSession over its transport
 * and turns session states and errors into what the connection screen shows
 * (spec §7.1, §11). The Measure screen reads Frames from `session`.
 */
import { BoardSession, type SessionState } from '@balancelab/device';
import type { Transport, TransportInfo } from '@balancelab/transport';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ConnectionPath, PathId } from './paths.ts';
import { toConnectionProblem, type ConnectionProblem } from './problems.ts';

export type ConnectionPhase =
  | 'idle'
  | 'connecting'
  | 'initialising'
  | 'streaming'
  /** Spec §11: no report for > 500 ms; the session retries with backoff. */
  | 'reconnecting'
  /** Spec §11: no valid calibration; measurements are blocked. */
  | 'blocked'
  | 'failed';

export interface ConnectionState {
  pathId: PathId | null;
  phase: ConnectionPhase;
  problem: ConnectionProblem | null;
  /** Adapter name and firmware version; nothing else is shown (#21). */
  info: TransportInfo | null;
  /** From status reports and frame flags (PRT-20); null until known. */
  lowBattery: boolean | null;
  /** Spec §11: the connection was lost at least once; recordings are `interrupted`. */
  interrupted: boolean;
  session: BoardSession | null;
  connect: (pathId: PathId, file?: Blob, choice?: string) => Promise<void>;
  disconnect: () => Promise<void>;
}

export interface ConnectionStoreOptions {
  paths: readonly ConnectionPath[];
  /** Tests pass a session on a virtual clock. */
  createSession?: (transport: Transport) => BoardSession;
}

export type ConnectionStore = StoreApi<ConnectionState>;

const IDLE = {
  pathId: null,
  phase: 'idle',
  problem: null,
  info: null,
  lowBattery: null,
  interrupted: false,
  session: null,
} as const satisfies Partial<ConnectionState>;

const PHASE_OF: Record<SessionState, ConnectionPhase | null> = {
  idle: null,
  connecting: 'connecting',
  initialising: 'initialising',
  streaming: 'streaming',
  reconnecting: 'reconnecting',
  blocked: 'blocked',
  stopped: null,
};

export function createConnectionStore({
  paths,
  createSession = (transport) => new BoardSession({ transport }),
}: ConnectionStoreOptions): ConnectionStore {
  /** Bumped on every connect and disconnect, so a late callback cannot revive an old attempt. */
  let attempt = 0;
  let detach: (() => void)[] = [];

  return createStore<ConnectionState>()((set, get) => {
    const live = (mine: number) => mine === attempt;

    async function stopCurrent(): Promise<void> {
      const { session } = get();
      for (const d of detach) d();
      detach = [];
      if (session !== null) await session.stop();
    }

    return {
      ...IDLE,

      async connect(pathId, file, choice) {
        const path = paths.find((p) => p.id === pathId);
        if (path === undefined || !path.availability.available) return;
        const mine = ++attempt;
        await stopCurrent();
        if (!live(mine)) return;
        set({ ...IDLE, pathId, phase: 'connecting' });

        let session: BoardSession;
        try {
          const transport = await path.createTransport(file, choice);
          if (!live(mine)) return;
          session = createSession(transport);
          set({ session, info: transport.info });
        } catch (error) {
          if (live(mine)) set({ phase: 'failed', problem: toConnectionProblem(error) });
          return;
        }

        detach = [
          session.onState((s) => {
            const phase = PHASE_OF[s];
            if (!live(mine) || phase === null) return;
            set(
              phase === 'blocked'
                ? { phase, problem: 'calibration-blocked' }
                : phase === 'reconnecting'
                  ? { phase, interrupted: true }
                  : { phase },
            );
          }),
          session.onEvent((e) => {
            if (!live(mine)) return;
            if (e.type === 'battery') set({ lowBattery: e.lowBattery });
            if (e.type === 'interrupted') set({ interrupted: true });
          }),
          session.onFrame((f) => {
            // PRT-20: a low-battery frame flag wins over an older status report.
            if (live(mine) && f.flags.lowBattery === true && get().lowBattery !== true) {
              set({ lowBattery: true });
            }
          }),
        ];

        try {
          await session.start();
        } catch (error) {
          if (!live(mine)) return;
          for (const d of detach) d();
          detach = [];
          set({ phase: 'failed', problem: toConnectionProblem(error), session: null });
        }
      },

      async disconnect() {
        attempt++;
        await stopCurrent();
        set({ ...IDLE });
      },
    };
  });
}
