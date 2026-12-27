/**
 * The connection store: picks a path, runs a BoardSession over its transport
 * and turns session states and errors into what the connection screen shows
 * (spec §7.1, §11). The Measure screen reads Frames from `session`.
 */
import { BoardSession, type BoardSessionOptions, type SessionState } from '@balancelab/device';
import { INPUT_BUTTONS_EXT19, parseCalibration, type DataMode } from '@balancelab/protocol';
import {
  hexToBytes,
  realScheduler,
  ReplayTransport,
  SessionRecorder,
  type Transport,
  type TransportInfo,
} from '@balancelab/transport';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ConnectionPath, PathId } from './paths.ts';
import { ConnectionProblemError, toConnectionProblem, type ConnectionProblem } from './problems.ts';

export type ConnectionPhase =
  | 'idle'
  | 'connecting'
  | 'initialising'
  | 'streaming'
  /** Spec §11: no report for > 500 ms; the session retries with backoff. */
  | 'reconnecting'
  /** Spec §11: no valid calibration; measurements are blocked. */
  | 'blocked'
  /** A replay reached its end; the last values stay on screen. */
  | 'ended'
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
  /** Records the running session (REC-01); null for a replay. */
  recorder: SessionRecorder | null;
  /** Set while a recording is played: pause, speed and position. */
  replay: ReplayTransport | null;
  /** The path's own transport, for the diagnostics view (#44); null when idle. */
  transport: Transport | null;
  /** PRT-09 (verify): the data reporting mode sessions ask for; 0x34 unless diagnostics change it. */
  dataMode: DataMode;
  /** Diagnostics (#44): sets the mode and, when a board is connected, connects again with it. */
  setDataMode: (mode: DataMode) => Promise<void>;
  connect: (pathId: PathId, file?: Blob, choice?: string) => Promise<void>;
  disconnect: () => Promise<void>;
  /** Connects again the same way: plays a recording from its start, for example. */
  restart: () => Promise<void>;
}

type Playback = NonNullable<BoardSessionOptions['playback']>;

export interface ConnectionStoreOptions {
  paths: readonly ConnectionPath[];
  /** Tests pass a session on a virtual clock. */
  createSession?: (transport: Transport, playback?: Playback, mode?: DataMode) => BoardSession;
  /** Host clock in ms, for the recorder. */
  nowMs?: () => number;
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
  recorder: null,
  replay: null,
  transport: null,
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

/**
 * ADR-007: a recording made mid-session has no handshake, so it plays with its own
 * calibration. Undefined when the file has none: then it must hold a handshake.
 */
function playbackOf({ recording }: ReplayTransport): Playback | undefined {
  const { calibration } = recording.header;
  if (calibration === null) return undefined;
  const parsed = parseCalibration(hexToBytes(calibration));
  if (!parsed.ok) throw new ConnectionProblemError('recording-invalid', parsed.error.message);
  return { calibration: parsed.value };
}

export function createConnectionStore({
  paths,
  createSession = (transport, playback, mode) =>
    new BoardSession({
      transport,
      ...(playback === undefined ? {} : { playback }),
      ...(mode === undefined ? {} : { mode }),
    }),
  nowMs = () => realScheduler.now(),
}: ConnectionStoreOptions): ConnectionStore {
  /** Bumped on every connect and disconnect, so a late callback cannot revive an old attempt. */
  let attempt = 0;
  let detach: (() => void)[] = [];
  let lastFile: Blob | undefined;
  let lastChoice: string | undefined;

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
      dataMode: INPUT_BUTTONS_EXT19,

      async connect(pathId, file, choice) {
        const path = paths.find((p) => p.id === pathId);
        if (path === undefined || !path.availability.available) return;
        const mine = ++attempt;
        lastFile = file;
        lastChoice = choice;
        await stopCurrent();
        if (!live(mine)) return;
        set({ ...IDLE, pathId, phase: 'connecting' });

        let session: BoardSession;
        try {
          const transport = await path.createTransport(file, choice);
          if (!live(mine)) return;
          if (transport instanceof ReplayTransport) {
            session = createSession(transport, playbackOf(transport));
            const interrupted = transport.recording.header.interrupted === true;
            set({ session, info: transport.info, replay: transport, transport, interrupted });
          } else {
            const recorder = new SessionRecorder(transport, { nowMs });
            session = createSession(recorder.transport, undefined, get().dataMode);
            set({ session, info: transport.info, recorder, transport });
          }
        } catch (error) {
          if (live(mine)) set({ phase: 'failed', problem: toConnectionProblem(error) });
          return;
        }

        detach = [
          session.onState((s) => {
            const phase = s === 'stopped' && get().replay !== null ? 'ended' : PHASE_OF[s];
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
            if (e.type === 'interrupted') {
              get().recorder?.markInterrupted();
              set({ interrupted: true });
            }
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
          set({
            phase: 'failed',
            problem: toConnectionProblem(error),
            session: null,
            recorder: null,
            transport: null,
          });
        }
      },

      async disconnect() {
        attempt++;
        await stopCurrent();
        set({ ...IDLE });
      },

      async setDataMode(mode) {
        set({ dataMode: mode });
        const { pathId, replay } = get();
        if (pathId !== null && replay === null) await get().restart();
      },

      async restart() {
        const { pathId } = get();
        if (pathId !== null) await get().connect(pathId, lastFile, lastChoice);
      },
    };
  });
}
