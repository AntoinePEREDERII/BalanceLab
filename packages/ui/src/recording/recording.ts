/**
 * The recording store (REC-01): record the running session, then save it as a
 * `.blrec` file. The recording stays in memory until the person discards it or
 * starts another one after a save, so a storage error never loses it (spec §11).
 */
import type { BoardSession } from '@balancelab/device';
import { encodeCalibration } from '@balancelab/protocol';
import { bytesToHex, encodeBlrec, type Blrec, type SessionRecorder } from '@balancelab/transport';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { ConnectionStore } from '../connection/connection.ts';

export type SaveResult = 'saved' | 'cancelled';
/** Shell-specific: a download on the web, a save dialog on the desktop. Rejects on a storage error. */
export type SaveFile = (bytes: Uint8Array, name: string) => Promise<SaveResult>;

export type RecordingStatus = 'idle' | 'recording' | 'unsaved' | 'saving' | 'saved';

export interface RecordingState {
  status: RecordingStatus;
  startedAt: Date | null;
  /** Spec §11: the connection was lost during this recording. */
  interrupted: boolean;
  /** The last save hit a storage error; the recording is still here. */
  failed: boolean;
  /** Record every new connection from before it opens (#126). Off by default. */
  fromStart: boolean;
  /** The in-memory safety copy, once stopped. */
  recording: Blrec | null;
  setFromStart: (fromStart: boolean) => void;
  start: () => void;
  stop: () => void;
  save: () => Promise<void>;
  discard: () => void;
}

export type RecordingStore = StoreApi<RecordingState>;

export interface RecordingStoreOptions {
  connection: ConnectionStore;
  saveFile: SaveFile;
  appVersion: string;
  now?: () => Date;
}

/** PRT-02: the Bluetooth name of the board. */
const BOARD_NAME = 'Nintendo RVL-WBC-01';

/** Date and time only: a file name never carries a person's name. */
export function recordingFileName(startedAt: string): string {
  return `balancelab-${startedAt.replace(/\.\d+Z$/, 'Z').replaceAll(':', '-')}.blrec`;
}

/** A new recording never replaces one that is not saved. */
const isFree = (status: RecordingStatus) => status === 'idle' || status === 'saved';

function calibrationHex(session: BoardSession | null): string | null {
  const calibration = session?.calibration ?? null;
  const block = calibration === null ? null : encodeCalibration(calibration);
  return block?.ok === true ? bytesToHex(block.value) : null;
}

export function createRecordingStore({
  connection,
  saveFile,
  appVersion,
  now = () => new Date(),
}: RecordingStoreOptions): RecordingStore {
  let active: SessionRecorder | null = null;

  /** `calibration` is null before the session has read it. */
  function begin(recorder: SessionRecorder, calibration: string | null): void {
    const startedAt = now();
    recorder.start({
      app: { name: 'BalanceLab', version: appVersion },
      deviceName: BOARD_NAME,
      calibration,
      startedAt: startedAt.toISOString(),
    });
    active = recorder;
    store.setState({
      status: 'recording',
      startedAt,
      interrupted: false,
      failed: false,
      recording: null,
    });
  }

  const store = createStore<RecordingState>()((set, get) => ({
    status: 'idle',
    startedAt: null,
    interrupted: false,
    failed: false,
    fromStart: false,
    recording: null,

    setFromStart(fromStart) {
      set({ fromStart });
    },

    start() {
      if (!isFree(get().status)) return;
      const { recorder, session, phase } = connection.getState();
      if (recorder === null || !session?.calibration || phase !== 'streaming') return;
      begin(recorder, calibrationHex(session));
    },

    stop() {
      if (active === null) return;
      const recording = active.stop();
      active = null;
      set({ status: 'unsaved', recording, interrupted: recording.header.interrupted === true });
    },

    async save() {
      const { status, recording } = get();
      if (recording === null || status === 'saving') return;
      set({ status: 'saving', failed: false });
      try {
        const bytes = await encodeBlrec(recording);
        if (!bytes.ok) throw bytes.error;
        const result = await saveFile(bytes.value, recordingFileName(recording.header.startedAt));
        // A cancelled "Save again" does not undo the first save.
        set({ status: result === 'saved' ? 'saved' : status });
      } catch {
        set({ status: 'unsaved', failed: true });
      }
    },

    discard() {
      const { status } = get();
      if (status !== 'unsaved' && status !== 'saved') return;
      set({ status: 'idle', recording: null, startedAt: null, interrupted: false, failed: false });
    },
  }));

  connection.subscribe((s, prev) => {
    // Disconnected, failed, or another path chosen: what was recorded so far is kept.
    if (active !== null && s.recorder !== active) {
      store.getState().stop();
      // No board was reached: there is nothing to keep, and the next try can be recorded.
      if (store.getState().recording?.records.length === 0) store.getState().discard();
    }
    // The connection store publishes the recorder before the transport opens.
    const { fromStart, status } = store.getState();
    if (s.recorder !== null && s.recorder !== prev.recorder && fromStart && isFree(status)) {
      begin(s.recorder, null);
    }
    if (active === null) return;
    if (s.phase === 'streaming' && prev.phase !== 'streaming') {
      const calibration = calibrationHex(s.session);
      if (calibration !== null) active.setCalibration(calibration);
    }
    if (s.phase === 'reconnecting' && !store.getState().interrupted) {
      store.setState({ interrupted: true });
    }
  });
  return store;
}
