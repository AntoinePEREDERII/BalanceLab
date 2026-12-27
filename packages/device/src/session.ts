/**
 * BoardSession (BRD-01, BRD-02): the driver state machine over any Transport
 * (spec §6.1 layer 2). It initialises the board, reads and checks the
 * calibration, streams Frames (spec §6.4) and reconnects after a silence
 * (spec §11). It never knows which transport it runs on (invariant 1).
 */
import {
  ADDR_CALIBRATION_HEADER,
  ADDR_EXTENSION_ID,
  ADDR_EXTENSION_INIT_1,
  ADDR_EXTENSION_INIT_2,
  ADDR_REFERENCE_TEMPERATURE,
  CALIBRATION_READ_LENGTH,
  computeCop,
  convert,
  decodeBoardData,
  decodeInput,
  DEFAULT_COP_MIN_KG,
  DEFAULT_EXTREME_NEGATIVE_KG,
  DEFAULT_GEOMETRY,
  DEFAULT_RATED_LOAD_KG,
  encodeOutput,
  EXTENSION_ID_LENGTH,
  EXTENSION_INIT_1_VALUE,
  EXTENSION_INIT_2_VALUE,
  INPUT_BUTTONS_EXT19,
  INPUT_BUTTONS_EXT8,
  isBoardExtensionId,
  OUTPUT_WRITE_MEMORY,
  parseCalibrationRead,
  READ_CHUNK,
  REFERENCE_READ_LENGTH,
  type BoardGeometry,
  type Calibration,
  type InputReport,
  type OutputReport,
} from '@balancelab/protocol';
import {
  realScheduler,
  type RawReport,
  type Scheduler,
  type Transport,
  type TransportState,
} from '@balancelab/transport';
import { MemoryCalibrationCache, type CalibrationCache } from './calibration-cache.ts';
import type { Frame } from './frame.ts';
import { IntervalStats, type SessionStats } from './stats.ts';

export type SessionState =
  | 'idle'
  | 'connecting'
  | 'initialising'
  | 'streaming'
  | 'reconnecting'
  /** Spec §11: no valid calibration, read or cached; measurements are blocked. */
  | 'blocked'
  | 'stopped';

export type DeviceErrorCode =
  'timeout' | 'read-error' | 'not-a-board' | 'bad-calibration' | 'stopped';

export class DeviceError extends Error {
  override readonly name = 'DeviceError';
  readonly code: DeviceErrorCode;
  constructor(code: DeviceErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export type SessionEvent =
  /** Spec §11: the recording must be marked `interrupted`. */
  | { type: 'interrupted'; tUs: number }
  | { type: 'reconnected'; attempts: number }
  | { type: 'button'; down: boolean; tUs: number }
  | { type: 'battery'; statusBattery: number; lowBattery: boolean }
  /** PRT-34: the stored CRC does not match; a warning until J+21 confirms the algorithm. */
  | { type: 'checksum-mismatch' }
  | { type: 'calibration-from-cache'; reason: DeviceErrorCode }
  | { type: 'calibration-failed'; reason: DeviceErrorCode }
  | { type: 'overload'; totalKg: number };

export interface ReconnectOptions {
  /** Spec §11: silence longer than this means the connection is lost. */
  silenceMs: number;
  /** Spec §11: exponential backoff from 0.5 s … */
  minBackoffMs: number;
  /** … to 5 s. */
  maxBackoffMs: number;
}

export interface BoardSessionOptions {
  transport: Transport;
  scheduler?: Scheduler;
  /** PRT-09: 0x34 (default) also carries temperature and battery. */
  mode?: typeof INPUT_BUTTONS_EXT8 | typeof INPUT_BUTTONS_EXT19;
  /** PRT-17: sensor spacing; keep it in the board profile. */
  geometry?: BoardGeometry;
  copMinKg?: number;
  extremeNegativeKg?: number;
  /** PRT-18 (research). */
  ratedLoadKg?: number;
  /**
   * PRT-20 (research): extension byte 10 below this sets `lowBattery`.
   * Default 0x6A, the "empty" bar, until J+21 fixes the threshold.
   */
  lowBatteryRaw?: number;
  /** PRT-36 (research): host timeout per command; the Linux driver uses 1 s. */
  commandTimeoutMs?: number;
  /** Spec §11: calibration read attempts before the cache. */
  calibrationAttempts?: number;
  /** Spec §11: cache keyed by board address. */
  calibrationCache?: CalibrationCache;
  /** Frames further apart than this are flagged `gapBefore` (spec §10.1: 50 ms). */
  gapMs?: number;
  /** Status request period while streaming, for the battery flag (PRT-24, PRT-26). 0 = never. */
  statusIntervalMs?: number;
  reconnect?: Partial<ReconnectOptions>;
  /**
   * The transport replays a recording: stream at once with the recording's own
   * calibration. Nothing is sent, a silence is a pause, and the end of the
   * recording stops the session instead of reconnecting (REC-01).
   */
  playback?: { calibration: Calibration };
}

const DEFAULT_RECONNECT: ReconnectOptions = {
  silenceMs: 500,
  minBackoffMs: 500,
  maxBackoffMs: 5000,
};
/** PRT-10: LED 1 shows the session is streaming. */
const LED_ON: [boolean, boolean, boolean, boolean] = [true, false, false, false];
const plain = { rumble: false, ackRequest: false } as const;

interface Waiter {
  match: (r: InputReport) => boolean;
  last: (r: InputReport) => boolean;
  need: number;
  got: InputReport[];
  resolve: (r: InputReport[]) => void;
  reject: (e: Error) => void;
  timer: unknown;
}

/** PRT-26: the content of a status report (0x20), as the board sent it. */
export interface StatusReading {
  /** Battery byte of the status report (PRT-26). */
  battery: number;
  /** Battery-low flag 0x01 of the status report (PRT-26). */
  batteryLow: boolean;
}

/** Bytes read during initialisation, kept as read, for the diagnostics view (#44). */
export interface BoardDiagnostics {
  /** PRT-09: the data reporting mode the session asks for. */
  mode: 0x32 | 0x34;
  /** Report ID of the last data report accepted, or null before the first. */
  lastDataReportId: number | null;
  /** PRT-04: the EXTENSION_ID_LENGTH bytes read at ADDR_EXTENSION_ID, or null before they are read. */
  extensionId: Uint8Array | null;
  /** PRT-05: the CALIBRATION_READ_LENGTH bytes read at ADDR_CALIBRATION_HEADER, as read, or null. */
  calibrationBlock: Uint8Array | null;
  /** The REFERENCE_READ_LENGTH bytes read at ADDR_REFERENCE_TEMPERATURE, as read, or null. */
  referenceBlock: Uint8Array | null;
  /** Where the calibration in use came from; null before there is one. */
  calibrationSource: 'board' | 'cache' | 'playback' | null;
}

export class BoardSession {
  readonly #transport: Transport;
  readonly #scheduler: Scheduler;
  readonly #mode: typeof INPUT_BUTTONS_EXT8 | typeof INPUT_BUTTONS_EXT19;
  readonly #geometry: BoardGeometry;
  readonly #copMinKg: number;
  readonly #extremeNegativeKg: number;
  readonly #ratedLoadKg: number;
  readonly #lowBatteryRaw: number;
  readonly #timeoutMs: number;
  readonly #attempts: number;
  readonly #cache: CalibrationCache;
  readonly #gapMs: number;
  readonly #statusIntervalMs: number;
  readonly #reconnect: ReconnectOptions;
  readonly #playback: BoardSessionOptions['playback'];

  readonly #frameListeners = new Set<(f: Frame) => void>();
  readonly #stateListeners = new Set<(s: SessionState) => void>();
  readonly #eventListeners = new Set<(e: SessionEvent) => void>();
  readonly #waiters = new Set<Waiter>();
  readonly #stats = new IntervalStats();

  #state: SessionState = 'idle';
  #calibration: Calibration | null = null;
  #diag: Omit<BoardDiagnostics, 'mode'> = {
    lastDataReportId: null,
    extensionId: null,
    calibrationBlock: null,
    referenceBlock: null,
    calibrationSource: null,
  };
  #seq = 0;
  #lastFrameTUs: number | null = null;
  #gapPending = false;
  #button = false;
  #statusLow = false;
  #overload = false;
  #watchdog: unknown = null;
  #statusTimer: unknown = null;
  #reconnecting = false;
  /** The running reconnect loop: a new start() waits for it to settle (#90). */
  #reconnectTask: Promise<void> | null = null;
  #backoff: { timer: unknown; resolve: () => void } | null = null;
  #reconnects = 0;
  /** Incremented by stop(): work begun before a stop sees a changed epoch and gives up. */
  #epoch = 0;
  #unsubscribe: (() => void)[] = [];

  constructor(options: BoardSessionOptions) {
    this.#transport = options.transport;
    this.#scheduler = options.scheduler ?? realScheduler;
    this.#mode = options.mode ?? INPUT_BUTTONS_EXT19;
    this.#geometry = options.geometry ?? DEFAULT_GEOMETRY;
    this.#copMinKg = options.copMinKg ?? DEFAULT_COP_MIN_KG;
    this.#extremeNegativeKg = options.extremeNegativeKg ?? DEFAULT_EXTREME_NEGATIVE_KG;
    this.#ratedLoadKg = options.ratedLoadKg ?? DEFAULT_RATED_LOAD_KG;
    this.#lowBatteryRaw = options.lowBatteryRaw ?? 0x6a;
    this.#timeoutMs = options.commandTimeoutMs ?? 1000;
    this.#attempts = options.calibrationAttempts ?? 3;
    this.#cache = options.calibrationCache ?? new MemoryCalibrationCache();
    this.#gapMs = options.gapMs ?? 50;
    this.#statusIntervalMs = options.statusIntervalMs ?? 30_000;
    this.#reconnect = { ...DEFAULT_RECONNECT, ...options.reconnect };
    this.#playback = options.playback;
  }

  get state(): SessionState {
    return this.#state;
  }
  /** The calibration in use, or null before it is known. */
  get calibration(): Calibration | null {
    return this.#calibration;
  }
  /** Bytes read during initialisation and the reporting state (#44). A copy. */
  get diagnostics(): BoardDiagnostics {
    const copy = (b: Uint8Array | null) => (b === null ? null : b.slice());
    return {
      mode: this.#mode,
      lastDataReportId: this.#diag.lastDataReportId,
      extensionId: copy(this.#diag.extensionId),
      calibrationBlock: copy(this.#diag.calibrationBlock),
      referenceBlock: copy(this.#diag.referenceBlock),
      calibrationSource: this.#diag.calibrationSource,
    };
  }

  /**
   * PRT-24: sends a status request now and resolves with the 0x20 answer (PRT-26).
   * The answer also goes through the usual path: the `battery` event, and
   * reporting set again (PRT-23).
   * Only while `streaming`, and never in playback: otherwise it rejects with
   * DeviceError('stopped'). It rejects with DeviceError('timeout') after commandTimeoutMs.
   */
  async requestStatus(): Promise<StatusReading> {
    if (this.#state !== 'streaming' || this.#playback !== undefined) {
      throw new DeviceError('stopped', `no status request while ${this.#state}`);
    }
    const r = await this.#request({ type: 'status-request', ...plain }, (x) => x.type === 'status');
    /* v8 ignore next -- the request only matches status reports */
    if (r.type !== 'status') throw new DeviceError('read-error', 'not a status report');
    this.#afterStatus(r);
    return { battery: r.battery, batteryLow: r.batteryLow };
  }

  get stats(): SessionStats {
    return { ...this.#stats.snapshot(), reconnects: this.#reconnects };
  }

  onFrame(listener: (f: Frame) => void): () => void {
    this.#frameListeners.add(listener);
    return () => this.#frameListeners.delete(listener);
  }
  onState(listener: (s: SessionState) => void): () => void {
    this.#stateListeners.add(listener);
    return () => this.#stateListeners.delete(listener);
  }
  onEvent(listener: (e: SessionEvent) => void): () => void {
    this.#eventListeners.add(listener);
    return () => this.#eventListeners.delete(listener);
  }

  /** Opens the transport and initialises the board. Resolves once streaming or blocked. */
  async start(signal?: AbortSignal): Promise<void> {
    this.#ensureStartable();
    // An attempt begun before stop() may still be opening the transport. Let it settle (it
    // closes what it opened), so it cannot close the transport this start opens.
    if (this.#reconnectTask !== null) {
      await this.#reconnectTask;
      this.#ensureStartable(); // another start() may have run meanwhile
    }
    this.#unsubscribe = [
      this.#transport.onReport((r) => {
        this.#onReport(r);
      }),
      this.#transport.onState((s) => {
        this.#onTransportState(s);
      }),
    ];
    this.#setState('connecting');
    const epoch = this.#epoch;
    try {
      await this.#transport.open(signal);
      await this.#initialise(epoch);
    } catch (e) {
      if (epoch === this.#epoch) await this.stop();
      else await this.#closeQuietly(); // stop() ran during open(): close what it opened
      throw e;
    }
  }

  #ensureStartable(): void {
    const s = this.#now();
    if (s !== 'idle' && s !== 'stopped') {
      throw new DeviceError('stopped', `cannot start from ${s}`);
    }
  }

  async stop(): Promise<void> {
    if (this.#state === 'stopped') return;
    this.#epoch++;
    this.#setState('stopped');
    this.#clearTimers();
    this.#rejectWaiters(new DeviceError('stopped', 'session stopped'));
    for (const u of this.#unsubscribe) u();
    this.#unsubscribe = [];
    await this.#transport.close();
  }

  // ── Initialisation ────────────────────────────────────────────────────

  /** Throws `stopped` when stop() ran since `epoch` was read, so a late await cannot revive it. */
  #ensureLive(epoch: number): void {
    if (epoch !== this.#epoch) throw new DeviceError('stopped', 'session stopped');
  }

  async #initialise(epoch: number): Promise<void> {
    this.#ensureLive(epoch);
    this.#diag = {
      lastDataReportId: null,
      extensionId: null,
      calibrationBlock: null,
      referenceBlock: null,
      calibrationSource: null,
    };
    if (this.#playback !== undefined) {
      this.#calibration = this.#playback.calibration;
      this.#diag.calibrationSource = 'playback';
      this.#setState('streaming');
      return;
    }
    this.#setState('initialising');
    // PRT-32 notes: start with a status request (PRT-24), answered by 0x20 (PRT-26).
    const status = await this.#request(
      { type: 'status-request', ...plain },
      (r) => r.type === 'status',
    );
    this.#onStatus(status);
    await this.#writeRegister(ADDR_EXTENSION_INIT_1, EXTENSION_INIT_1_VALUE); // PRT-32 step 1
    await this.#writeRegister(ADDR_EXTENSION_INIT_2, EXTENSION_INIT_2_VALUE); // PRT-32 step 2
    const id = await this.#readRegisters(ADDR_EXTENSION_ID, EXTENSION_ID_LENGTH); // PRT-04
    this.#diag.extensionId = id.slice();
    if (!isBoardExtensionId(id)) {
      throw new DeviceError('not-a-board', 'the extension ID does not end with 04 02 (PRT-04)');
    }
    const calibration = await this.#loadCalibration();
    this.#ensureLive(epoch);
    if (calibration === null) {
      this.#setState('blocked');
      return;
    }
    this.#calibration = calibration;
    // PRT-23: continuous reporting on the PRT-09 mode; PRT-10: LED on.
    await this.#send({ type: 'reporting-mode', mode: this.#mode, continuous: true, ...plain });
    await this.#send({ type: 'leds', leds: LED_ON, ...plain });
    this.#ensureLive(epoch);
    this.#setState('streaming');
    this.#armWatchdog();
    this.#armStatus();
  }

  /** Spec §11: retry ×3, then the cache for this address, otherwise null (blocked). */
  async #loadCalibration(): Promise<Calibration | null> {
    const address = this.#transport.info.boardAddress;
    let reason: DeviceErrorCode = 'bad-calibration';
    for (let attempt = 0; attempt < this.#attempts; attempt++) {
      try {
        const region = await this.#readRegisters(ADDR_CALIBRATION_HEADER, CALIBRATION_READ_LENGTH);
        this.#diag.calibrationBlock = region.slice();
        const reference = await this.#readRegisters(
          ADDR_REFERENCE_TEMPERATURE,
          REFERENCE_READ_LENGTH,
        );
        this.#diag.referenceBlock = reference.slice();
        const parsed = parseCalibrationRead(region, reference);
        if (!parsed.ok) {
          reason = 'bad-calibration';
          continue;
        }
        if (!parsed.value.checksumOk) this.#emit({ type: 'checksum-mismatch' });
        if (address !== undefined) this.#cache.set(address, parsed.value.calibration);
        this.#diag.calibrationSource = 'board';
        return parsed.value.calibration;
      } catch (e) {
        if (!(e instanceof DeviceError) || e.code === 'stopped') throw e;
        reason = e.code;
      }
    }
    const cached = address === undefined ? undefined : this.#cache.get(address);
    if (cached !== undefined) {
      this.#emit({ type: 'calibration-from-cache', reason });
      this.#diag.calibrationSource = 'cache';
      return cached;
    }
    this.#emit({ type: 'calibration-failed', reason });
    return null;
  }

  async #writeRegister(address: number, value: number): Promise<void> {
    // PRT-25/PRT-29: every write is answered by an ack for report 0x16.
    await this.#request(
      { type: 'write-memory', space: 'registers', address, data: Uint8Array.of(value), ...plain },
      (r) => r.type === 'ack' && r.report === OUTPUT_WRITE_MEMORY,
    );
  }

  /** PRT-27/PRT-28/PRT-33: a read answered by ⌈size/16⌉ 0x21 reports, address +16 each. */
  async #readRegisters(address: number, size: number): Promise<Uint8Array> {
    const chunks = Math.ceil(size / READ_CHUNK);
    // An error ends the read with a single report (PRT-28), so count it as the last chunk.
    const answers = this.#collect(
      (r) => r.type === 'read-data',
      chunks,
      (r) => r.type === 'read-data' && r.error !== 0,
    );
    await this.#send({ type: 'read-memory', space: 'registers', address, size, ...plain });
    const out = new Uint8Array(size);
    (await answers).forEach((r, i) => {
      /* v8 ignore next -- the collector only matches read-data */
      if (r.type !== 'read-data') return;
      if (r.error !== 0) {
        throw new DeviceError(
          'read-error',
          `read at 0x${address.toString(16)} failed with error ${String(r.error)}`,
        );
      }
      const at = i * READ_CHUNK;
      if (
        r.addressLow !== ((address + at) & 0xffff) ||
        r.data.length !== Math.min(READ_CHUNK, size - at)
      ) {
        throw new DeviceError('read-error', `unexpected chunk at 0x${r.addressLow.toString(16)}`);
      }
      out.set(r.data, at);
    });
    return out;
  }

  // ── Transport plumbing ────────────────────────────────────────────────

  async #send(report: OutputReport): Promise<void> {
    const bytes = encodeOutput(report);
    /* v8 ignore next -- the session only builds valid reports */
    if (!bytes.ok) throw bytes.error;
    await this.#transport.send(bytes.value);
  }

  async #request(report: OutputReport, match: (r: InputReport) => boolean): Promise<InputReport> {
    const answer = this.#collect(match, 1);
    await this.#send(report);
    const [r] = await answer;
    /* v8 ignore next -- the collector resolves with exactly one report */
    if (r === undefined) throw new DeviceError('timeout', 'no answer');
    return r;
  }

  /**
   * Collects the next `count` matching reports, registered before the request
   * is sent so that answers delivered in one burst are not lost. `last` ends
   * the collection early (an error report).
   */
  #collect(
    match: (r: InputReport) => boolean,
    count: number,
    last: (r: InputReport) => boolean = () => false,
  ): Promise<InputReport[]> {
    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        match,
        last,
        need: count,
        got: [],
        resolve,
        reject,
        timer: this.#scheduler.setTimeout(() => {
          this.#waiters.delete(waiter);
          reject(
            new DeviceError('timeout', `no answer within ${String(this.#timeoutMs)} ms (PRT-36)`),
          );
        }, this.#timeoutMs),
      };
      this.#waiters.add(waiter);
    });
  }

  #rejectWaiters(e: Error): void {
    for (const w of this.#waiters) {
      this.#scheduler.clearTimeout(w.timer);
      w.reject(e);
    }
    this.#waiters.clear();
  }

  #onReport(raw: RawReport): void {
    if (this.#state === 'stopped') return;
    const decoded = decodeInput(raw.bytes);
    if (!decoded.ok) return; // unknown or malformed reports are ignored
    const r = decoded.value;
    if (this.#state === 'streaming') this.#armWatchdog();
    this.#onButtons(r.a, raw.tUs);
    for (const w of this.#waiters) {
      if (!w.match(r)) continue;
      w.got.push(r);
      if (w.got.length >= w.need || w.last(r)) {
        this.#waiters.delete(w);
        this.#scheduler.clearTimeout(w.timer);
        w.resolve(w.got);
      }
      return;
    }
    if (r.type === 'status') {
      this.#afterStatus(r);
      return;
    }
    if (r.type === 'data' && this.#accepts(r.mode) && this.#state === 'streaming') {
      this.#diag.lastDataReportId = r.mode;
      this.#onData(r.extension, raw.tUs);
    }
  }

  #onTransportState(s: TransportState): void {
    if ((s === 'disconnected' || s === 'error') && this.#state === 'streaming') {
      if (this.#playback !== undefined) {
        void this.stop();
        return;
      }
      this.#startReconnect();
    }
  }

  /** A recording may come from a session in the other PRT-09 mode. */
  #accepts(mode: number): boolean {
    if (this.#playback === undefined) return mode === this.#mode;
    return mode === INPUT_BUTTONS_EXT8 || mode === INPUT_BUTTONS_EXT19;
  }

  // ── Streaming ─────────────────────────────────────────────────────────

  #onButtons(down: boolean, tUs: number): void {
    if (down === this.#button) return;
    this.#button = down; // PRT-11
    this.#emit({ type: 'button', down, tUs });
  }

  /** A status report outside initialisation: battery, then reporting set again. */
  #afterStatus(r: InputReport): void {
    this.#onStatus(r);
    // PRT-23/PRT-26: after a status report, data reporting must be set again.
    if (this.#state === 'streaming' && this.#playback === undefined) {
      void this.#send({
        type: 'reporting-mode',
        mode: this.#mode,
        continuous: true,
        ...plain,
      }).catch(() => undefined);
    }
  }

  #onStatus(r: InputReport): void {
    /* v8 ignore next -- callers pass status reports only */
    if (r.type !== 'status') return;
    this.#statusLow = r.batteryLow; // PRT-26 flag 0x01
    this.#emit({ type: 'battery', statusBattery: r.battery, lowBattery: r.batteryLow });
  }

  #onData(extension: Uint8Array, tUs: number): void {
    const cal = this.#calibration;
    const data = decodeBoardData(extension);
    /* v8 ignore next -- streaming implies a calibration; 0x32/0x34 carry ≥ 8 bytes */
    if (cal === null || !data.ok) return;
    const { raw, temperatureRaw, batteryRaw } = data.value;
    const w = convert(raw, cal, {
      extremeNegativeKg: this.#extremeNegativeKg,
      ratedLoadKg: this.#ratedLoadKg,
    });
    const cop = computeCop(w.kg, { geometry: this.#geometry, copMinKg: this.#copMinKg });
    const dtMs = this.#lastFrameTUs === null ? null : (tUs - this.#lastFrameTUs) / 1000;
    const gapBefore = this.#gapPending || (dtMs !== null && dtMs > this.#gapMs);
    this.#gapPending = false;
    this.#stats.frame(dtMs, this.#gapMs);
    this.#lastFrameTUs = tUs;
    const lowBattery =
      this.#statusLow || (batteryRaw !== undefined && batteryRaw < this.#lowBatteryRaw);
    const clamped = w.clamped || cop.clamped;
    if (w.overload && !this.#overload) this.#emit({ type: 'overload', totalKg: w.totalKg });
    this.#overload = w.overload;
    const frame: Frame = {
      seq: this.#seq++,
      tUs,
      raw,
      kg: w.kg,
      totalKg: w.totalKg,
      cop: cop.cop,
      button: this.#button,
      ...(temperatureRaw === undefined ? {} : { temperatureRaw }),
      ...(batteryRaw === undefined ? {} : { batteryRaw }),
      flags: {
        ...(gapBefore ? { gapBefore } : {}),
        ...(lowBattery ? { lowBattery } : {}),
        ...(w.overload ? { overload: true } : {}),
        ...(clamped ? { clamped } : {}),
      },
    };
    for (const l of [...this.#frameListeners]) l(frame);
  }

  #armStatus(): void {
    if (this.#statusIntervalMs <= 0) return;
    this.#statusTimer = this.#scheduler.setTimeout(() => {
      this.#statusTimer = null;
      if (this.#state !== 'streaming') return;
      void this.#send({ type: 'status-request', ...plain }).catch(() => undefined);
      this.#armStatus();
    }, this.#statusIntervalMs);
  }

  // ── Reconnection (BRD-02, spec §11) ───────────────────────────────────

  #armWatchdog(): void {
    if (this.#playback !== undefined) return;
    if (this.#watchdog !== null) this.#scheduler.clearTimeout(this.#watchdog);
    this.#watchdog = this.#scheduler.setTimeout(() => {
      this.#watchdog = null;
      if (this.#state === 'streaming') this.#startReconnect();
    }, this.#reconnect.silenceMs);
  }

  #startReconnect(): void {
    if (this.#reconnecting) return;
    const task = this.#reconnectLoop().finally(() => {
      if (this.#reconnectTask === task) this.#reconnectTask = null;
    });
    this.#reconnectTask = task;
  }

  async #reconnectLoop(): Promise<void> {
    if (this.#reconnecting) return;
    this.#reconnecting = true;
    this.#clearTimers();
    this.#setState('reconnecting');
    this.#gapPending = true;
    this.#emit({ type: 'interrupted', tUs: Math.round(this.#scheduler.now() * 1000) });
    let backoff = this.#reconnect.minBackoffMs;
    let attempts = 0;
    const epoch = this.#epoch;
    // #now() reads the state afresh: it changes while awaiting (stop, success).
    while (this.#now() === 'reconnecting') {
      await this.#delay(backoff);
      if (this.#now() !== 'reconnecting') break;
      attempts++;
      try {
        this.#rejectWaiters(new DeviceError('timeout', 'reconnecting'));
        await this.#transport.close();
        this.#ensureLive(epoch);
        await this.#transport.open();
        await this.#initialise(epoch);
        // A blocked board (no calibration) is not back: the state says so, no event.
        if (this.#now() === 'streaming') {
          this.#reconnects++;
          this.#emit({ type: 'reconnected', attempts });
        }
        break;
      } catch {
        if (epoch !== this.#epoch) {
          await this.#closeQuietly();
          break;
        }
        this.#setState('reconnecting');
        backoff = Math.min(this.#reconnect.maxBackoffMs, backoff * 2);
      }
    }
    this.#reconnecting = false;
  }

  async #closeQuietly(): Promise<void> {
    await this.#transport.close().catch(() => undefined);
  }

  #now(): SessionState {
    return this.#state;
  }

  /** A backoff wait that stop() can end early (#delay is used by the reconnect loop only). */
  #delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const timer = this.#scheduler.setTimeout(() => {
        this.#backoff = null;
        resolve();
      }, ms);
      this.#backoff = { timer, resolve };
    });
  }

  #clearTimers(): void {
    for (const t of [this.#watchdog, this.#statusTimer]) {
      if (t !== null) this.#scheduler.clearTimeout(t);
    }
    this.#watchdog = this.#statusTimer = null;
    if (this.#backoff !== null) {
      // Wake the reconnect loop now: it sees the new state and ends (a start() awaits it).
      this.#scheduler.clearTimeout(this.#backoff.timer);
      this.#backoff.resolve();
      this.#backoff = null;
    }
  }

  #setState(s: SessionState): void {
    if (s === this.#state) return;
    this.#state = s;
    for (const l of [...this.#stateListeners]) l(s);
  }

  #emit(e: SessionEvent): void {
    for (const l of [...this.#eventListeners]) l(e);
  }
}
