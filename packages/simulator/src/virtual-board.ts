/**
 * Level 1 simulator (spec §9): a byte-accurate virtual board. It reads the
 * output reports the host sends and answers with input reports, following
 * the facts of docs/protocol/ (PRT IDs in comments) and a simple timing model.
 * Pure TypeScript, paced by an injected Scheduler, seeded for determinism.
 */
import {
  ADDR_CALIBRATION,
  ADDR_CALIBRATION_CHECKSUM,
  ADDR_CALIBRATION_HEADER,
  ADDR_EXTENSION_ID,
  ADDR_EXTENSION_INIT_1,
  ADDR_EXTENSION_INIT_2,
  ADDR_REFERENCE_TEMPERATURE,
  BUTTON_A,
  calibrationChecksum,
  decodeOutput,
  EEPROM_SIZE,
  encodeBoardData,
  encodeCalibration,
  encodeInput,
  EXTENSION_INIT_1_VALUE,
  EXTENSION_INIT_2_VALUE,
  INPUT_BUTTONS,
  INPUT_BUTTONS_EXT19,
  INPUT_BUTTONS_EXT8,
  READ_CHUNK,
  READ_ERROR_NO_SUCH_ADDRESS,
  READ_ERROR_UNAVAILABLE,
  type InputReport,
  type OutputReport,
  type Quad,
} from '@balancelab/protocol';
import type { Scheduler } from '@balancelab/transport';
import { createPrng, type Prng } from './prng.ts';
import { makeProfile, rawFromKg, type BoardProfile } from './profile.ts';
import { createIntervalSource } from './timing.ts';

/** PRT-04: the 6-byte extension ID of the board. */
const BOARD_EXTENSION_ID = [0x00, 0x00, 0xa4, 0x20, 0x04, 0x02] as const;
/** PRT-07/PRT-08: extension register offsets 0x00–0x0A hold the live board data. */
const LIVE_DATA_END = 0x0a;
/** PRT-35: the extension registers are 0x100 bytes, mirrored over 0xA4xxxx and 0xA5xxxx. */
const EXTENSION_SPACES = new Set([0xa4, 0xa5]);
/** PRT-35: IR camera (0xB0xxxx) and speaker (0xA2xxxx) are absent on the board: error 7. */
const ABSENT_SPACES = new Set([0xb0, 0xa2]);

export interface VirtualBoardOptions {
  scheduler: Scheduler;
  profile?: Partial<BoardProfile>;
  /** PRNG seed for noise and jitter. Default 1. */
  seed?: number;
}

export type PowerOffReason = 'host' | 'idle';

type ReportListener = (bytes: Uint8Array, tUs: number) => void;

export class VirtualBoard {
  readonly profile: BoardProfile;
  readonly prng: Prng;
  readonly #scheduler: Scheduler;
  readonly #reportListeners = new Set<ReportListener>();
  readonly #powerOffListeners = new Set<(reason: PowerOffReason) => void>();

  #powered = false;
  #registers: Uint8Array = new Uint8Array(0x100);
  #eeprom = new Uint8Array(EEPROM_SIZE);
  /** 0: not initialised, 1: 0x55 written to 0xF0, 2: ready (PRT-32). */
  #initStage = 0;
  #mode = INPUT_BUTTONS;
  #continuous = false;
  #leds: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  #button = false;
  #loadKg: Quad<number> = [0, 0, 0, 0];
  #lastData: string | null = null;
  #queue: { bytes: Uint8Array; read: boolean }[] = [];
  #queueTimer: unknown = null;
  #sampleTimer: unknown = null;
  #idleTimer: unknown = null;
  #poweredAtMs = 0;
  #inBurst = false;
  /** Live controls (#105): they start from the profile, which stays read-only. */
  #noiseRaw: number;
  #battery: { raw: number; status: number; low: boolean };
  /** Where the battery drain counts from: power-on, or the last `setBattery`. */
  #drainFromMs = 0;
  readonly #nextInterval: (() => number) | null;

  constructor(options: VirtualBoardOptions) {
    this.#scheduler = options.scheduler;
    this.profile = makeProfile(options.profile);
    this.prng = createPrng(options.seed ?? 1);
    this.#noiseRaw = this.profile.noiseRaw;
    this.#battery = {
      raw: this.profile.batteryRaw,
      status: this.profile.statusBattery,
      low: this.profile.batteryLow,
    };
    // A separate stream, so a timing model does not change the noise of a given seed.
    const timing = this.profile.timing;
    this.#nextInterval =
      timing === null
        ? null
        : createIntervalSource(timing, createPrng(((options.seed ?? 1) ^ 0x9e3779b9) >>> 0));
  }

  get powered(): boolean {
    return this.#powered;
  }
  /** PRT-23: the input report ID data arrives on. */
  get mode(): number {
    return this.#mode;
  }
  get continuous(): boolean {
    return this.#continuous;
  }
  get leds(): readonly boolean[] {
    return this.#leds;
  }
  /** PRT-32: the two init writes were received. */
  get extensionReady(): boolean {
    return this.#initStage === 2;
  }

  /** Current noise standard deviation, raw counts. */
  get noiseRaw(): number {
    return this.#noiseRaw;
  }

  /** Current battery values, with the drain applied (PRT-20, PRT-26). */
  get battery(): { batteryRaw: number; statusBattery: number; batteryLow: boolean } {
    return {
      batteryRaw: this.#drained(this.#battery.raw),
      statusBattery: this.#drained(this.#battery.status),
      batteryLow: this.#batteryLow(),
    };
  }

  /** Live control (#105): the noise standard deviation, raw counts, from the next report. */
  setNoise(raw: number): void {
    if (!Number.isFinite(raw) || raw < 0)
      throw new RangeError(`noise must be ≥ 0, got ${String(raw)}`);
    this.#noiseRaw = raw;
  }

  /**
   * Live control (#105): battery values from the next report. The fields left out keep
   * their current (drained) value, and the profile's drain restarts from now.
   */
  setBattery(b: { batteryRaw?: number; statusBattery?: number; batteryLow?: boolean }): void {
    for (const v of [b.batteryRaw, b.statusBattery]) {
      if (v !== undefined && !(Number.isInteger(v) && v >= 0 && v <= 0xff))
        throw new RangeError(`battery values are bytes, got ${String(v)}`);
    }
    this.#battery = {
      raw: b.batteryRaw ?? this.#drained(this.#battery.raw),
      status: b.statusBattery ?? this.#drained(this.#battery.status),
      low: b.batteryLow ?? this.#battery.low,
    };
    this.#drainFromMs = this.#scheduler.now();
  }

  onReport(listener: ReportListener): () => void {
    this.#reportListeners.add(listener);
    return () => this.#reportListeners.delete(listener);
  }

  onPowerOff(listener: (reason: PowerOffReason) => void): () => void {
    this.#powerOffListeners.add(listener);
    return () => this.#powerOffListeners.delete(listener);
  }

  /** Power-up state: mode 0x30, not continuous, LED off, extension not initialised (PRT-23, PRT-32). */
  powerOn(): void {
    if (this.#powered) return;
    this.#powered = true;
    this.#poweredAtMs = this.#scheduler.now();
    this.#drainFromMs = this.#poweredAtMs;
    this.#inBurst = false;
    this.#registers = this.#buildRegisters();
    this.#initStage = 0;
    this.#mode = INPUT_BUTTONS;
    this.#continuous = false;
    this.#leds = [false, false, false, false];
    this.#lastData = this.#hex(this.#dataReport());
    this.#queue = [];
    this.#scheduleSample();
    this.#touch();
  }

  powerOff(reason: PowerOffReason = 'host'): void {
    if (!this.#powered) return;
    this.#powered = false;
    for (const t of [this.#queueTimer, this.#sampleTimer, this.#idleTimer]) {
      if (t !== null) this.#scheduler.clearTimeout(t);
    }
    this.#queueTimer = this.#sampleTimer = this.#idleTimer = null;
    this.#queue = [];
    for (const l of [...this.#powerOffListeners]) l(reason);
  }

  /** Load on each sensor in kg, order TR, BR, TL, BL. Negative values go below c0. */
  setLoad(kg: Quad<number>): void {
    this.#loadKg = [...kg];
  }

  /** PRT-11: the front button, reported as A. */
  setButton(down: boolean): void {
    this.#button = down;
    if (this.#powered) this.#touch();
  }

  /** Ideal raw value of each sensor with the profile's gain and offset errors, before noise. */
  rawValues(): Quad<number> {
    const { calibration: c, gain, offset, offsetDriftRawPerMin: drift } = this.profile;
    const minutes = this.#minutes();
    return this.#loadKg.map((kg, i) => {
      const c0 = c.kg0[i] ?? 0;
      const ideal = rawFromKg(kg, c0, c.kg17[i] ?? 0, c.kg34[i] ?? 0);
      return c0 + (gain[i] ?? 1) * (ideal - c0) + (offset[i] ?? 0) + (drift[i] ?? 0) * minutes;
    }) as Quad<number>;
  }

  /** Minutes since power-on (0 while off): drives the drift and the battery drain. */
  #minutes(): number {
    return this.#powered ? (this.#scheduler.now() - this.#poweredAtMs) / 60_000 : 0;
  }

  /** PRT-19: extension byte 8, with its drift. */
  #temperature(): number {
    const p = this.profile;
    return Math.min(
      0xff,
      Math.max(0, Math.round(p.temperatureRaw + p.temperatureDriftRawPerMin * this.#minutes())),
    );
  }

  /** PRT-20/PRT-26: `base` minus the battery drain since power-on or the last `setBattery`. */
  #drained(base: number): number {
    const from = Math.max(this.#poweredAtMs, this.#drainFromMs);
    const minutes = this.#powered ? (this.#scheduler.now() - from) / 60_000 : 0;
    return Math.max(0, Math.round(base - this.profile.batteryDrainRawPerMin * minutes));
  }

  #batteryLow(): boolean {
    const low = this.profile.lowBatteryRaw;
    return this.#battery.low || (low !== null && this.#drained(this.#battery.raw) < low);
  }

  /** An output report from the host, report ID first (PRT-21: no 0xA2 header). */
  receive(bytes: Uint8Array): void {
    if (!this.#powered) return;
    this.#touch();
    const decoded = decodeOutput(bytes);
    // Reports the codec does not handle (rumble 0x10, IR, speaker…) or malformed ones are ignored.
    if (!decoded.ok) return;
    const r = decoded.value;
    switch (r.type) {
      case 'leds':
        this.#leds = [...r.leds]; // PRT-10
        break;
      case 'reporting-mode':
        this.#mode = r.mode; // PRT-23
        this.#continuous = r.continuous;
        this.#lastData = null;
        break;
      case 'status-request':
        this.#enqueue(this.#statusReport()); // PRT-24, PRT-26
        break;
      case 'write-memory':
        // PRT-25/PRT-29: every write is acknowledged, so no second ack below.
        this.#enqueue(this.#ack(0x16, this.#write(r)));
        return;
      case 'read-memory':
        this.#read(r);
        break;
    }
    if (r.ackRequest) this.#enqueue(this.#ack(bytes[0] ?? 0, 0)); // PRT-22, PRT-29
  }

  #buildRegisters(): Uint8Array {
    const p = this.profile;
    const regs = new Uint8Array(0x100);
    const off = (addr: number) => addr & 0xff;
    const block = encodeCalibration(p.calibration);
    if (!block.ok) throw block.error; // a profile with an impossible calibration is a test bug
    regs.set(p.calibrationHeader, off(ADDR_CALIBRATION_HEADER)); // PRT-34
    regs.set(block.value, off(ADDR_CALIBRATION)); // PRT-05
    const crc = calibrationChecksum(
      block.value,
      Uint8Array.from(p.calibrationHeader),
      Uint8Array.from(p.reference),
    );
    /* v8 ignore next -- lengths are fixed */
    if (!crc.ok) throw crc.error;
    const c = crc.value;
    regs.set(
      [c >>> 24, (c >>> 16) & 0xff, (c >>> 8) & 0xff, c & 0xff],
      off(ADDR_CALIBRATION_CHECKSUM),
    );
    regs.set(p.reference, off(ADDR_REFERENCE_TEMPERATURE)); // PRT-34
    regs.set(BOARD_EXTENSION_ID, off(ADDR_EXTENSION_ID)); // PRT-04
    return regs;
  }

  /** PRT-07/PRT-08: the 11 board bytes, with seeded noise, quantised to u16. */
  #boardBytes(): Uint8Array {
    const noise = this.#noiseRaw;
    const raw = this.rawValues().map((v) => {
      const n = noise > 0 ? noise * this.prng.normal() : 0;
      return Math.min(0xffff, Math.max(0, Math.round(v + n)));
    }) as Quad<number>;
    const data = encodeBoardData({
      raw,
      temperatureRaw: this.#temperature(),
      batteryRaw: this.#drained(this.#battery.raw),
    });
    /* v8 ignore next -- values are clamped above */
    if (!data.ok) throw data.error;
    return data.value;
  }

  #buttons(): number {
    return this.#button ? BUTTON_A : 0; // PRT-11, PRT-31
  }

  #input(r: InputReport): Uint8Array {
    const bytes = encodeInput(r);
    /* v8 ignore next -- the board only builds valid reports */
    if (!bytes.ok) throw bytes.error;
    return bytes.value;
  }

  #common() {
    const buttons = this.#buttons();
    return { buttons, a: buttons !== 0 };
  }

  #statusReport(): Uint8Array {
    return this.#input({
      type: 'status',
      ...this.#common(),
      batteryLow: this.#batteryLow(),
      extensionConnected: true, // PRT-01: the extension is permanently attached
      speakerEnabled: false,
      irEnabled: false,
      leds: [...this.#leds],
      battery: this.#drained(this.#battery.status),
    });
  }

  #ack(report: number, result: number): Uint8Array {
    return this.#input({ type: 'ack', ...this.#common(), report, result });
  }

  /**
   * The data report for the current mode, or null when the mode is not one
   * the board produces (PRT-30 notes: only 0x30, 0x32 and 0x34). Before the
   * init writes the extension bytes are zero (simulator choice: the
   * encrypted stream of an uninitialised extension is not modelled).
   */
  #dataReport(): Uint8Array | null {
    const common = this.#common();
    if (this.#mode === INPUT_BUTTONS) return this.#input({ type: 'buttons', ...common });
    if (this.#mode !== INPUT_BUTTONS_EXT8 && this.#mode !== INPUT_BUTTONS_EXT19) return null;
    const length = this.#mode === INPUT_BUTTONS_EXT8 ? 8 : 19;
    const extension = new Uint8Array(length); // PRT-30: unused streamed bytes are 0x00
    if (this.extensionReady) extension.set(this.#boardBytes().slice(0, length));
    return this.#input({ type: 'data', mode: this.#mode, ...common, extension });
  }

  #hex(bytes: Uint8Array | null): string | null {
    return bytes === null ? null : Array.from(bytes).join(',');
  }

  #scheduleSample(): void {
    const { sampleIntervalMs: mean, sampleJitterMs: j } = this.profile;
    const ms =
      this.#nextInterval?.() ?? Math.max(1, mean + (j > 0 ? (this.prng.next() * 2 - 1) * j : 0));
    this.#sampleTimer = this.#scheduler.setTimeout(() => {
      this.#sample();
    }, ms);
  }

  /** PRT-23: continuous mode sends every sample; otherwise only when the report changes. */
  #sample(): void {
    this.#scheduleSample();
    if (this.profile.suspendDataDuringRead && this.#queue.some((q) => q.read)) return; // PRT-33
    if (this.#inDropout() || this.#lost()) return;
    const report = this.#dataReport();
    if (report === null) return;
    const key = this.#hex(report);
    if (!this.#continuous && key === this.#lastData) return;
    this.#lastData = key;
    this.#emit(report);
  }

  #inDropout(): boolean {
    const t = this.#scheduler.now() - this.#poweredAtMs;
    return this.profile.dropouts.some((d) => t >= d.startMs && t < d.startMs + d.durationMs);
  }

  /** Gilbert–Elliott loss of one data report. No PRNG draw when the model is off. */
  #lost(): boolean {
    const { probability, burstEnter, burstExit } = this.profile.loss;
    if (this.#inBurst) {
      if (this.prng.next() >= burstExit) return true;
      this.#inBurst = false;
    }
    if (burstEnter > 0 && this.prng.next() < burstEnter) {
      this.#inBurst = true;
      return true;
    }
    return probability > 0 && this.prng.next() < probability;
  }

  #enqueue(bytes: Uint8Array, read = false): void {
    this.#queue.push({ bytes, read });
    if (this.#queueTimer === null) this.#scheduleDrain();
  }

  /** PRT-36 (research): one queued answer every responseDelayMs, in order. */
  #scheduleDrain(): void {
    this.#queueTimer = this.#scheduler.setTimeout(() => {
      const next = this.#queue.shift();
      if (next !== undefined) this.#emit(next.bytes);
      if (this.#queue.length > 0) this.#scheduleDrain();
      else this.#queueTimer = null;
    }, this.profile.responseDelayMs);
  }

  #emit(bytes: Uint8Array): void {
    const tUs = Math.round(this.#scheduler.now() * 1000);
    for (const l of [...this.#reportListeners]) l(bytes, tUs);
  }

  /** PRT-37 (research): idle power-off, when the profile enables it. */
  #touch(): void {
    const ms = this.profile.idlePowerOffMs;
    if (ms === null) return;
    if (this.#idleTimer !== null) this.#scheduler.clearTimeout(this.#idleTimer);
    this.#idleTimer = this.#scheduler.setTimeout(() => {
      this.#idleTimer = null;
      this.powerOff('idle');
    }, ms);
  }

  /** PRT-25/PRT-35: stores a write; returns the ack result (8 outside the EEPROM). */
  #write(r: Extract<OutputReport, { type: 'write-memory' }>): number {
    if (r.space === 'eeprom') {
      const a = r.address & 0xffff; // PRT-35: the top byte is ignored
      if (a + r.data.length > EEPROM_SIZE) return READ_ERROR_NO_SUCH_ADDRESS;
      this.#eeprom.set(r.data, a);
      return 0;
    }
    // Writes to absent hardware are accepted and ignored; their ack result is unknown (PRT-29 research).
    if (!EXTENSION_SPACES.has(r.address >> 16)) return 0;
    const start = r.address & 0xff;
    r.data.forEach((b, i) => {
      this.#registers[(start + i) & 0xff] = b;
    });
    // PRT-32: 0x55 to 0xA400F0, then 0x00 to 0xA400FB.
    const wrote = (addr: number) => {
      const off = addr & 0xff;
      return ((off - start) & 0xff) < r.data.length;
    };
    if (
      wrote(ADDR_EXTENSION_INIT_1) &&
      this.#registers[ADDR_EXTENSION_INIT_1 & 0xff] === EXTENSION_INIT_1_VALUE
    ) {
      this.#initStage = Math.max(this.#initStage, 1);
    }
    if (
      this.#initStage >= 1 &&
      wrote(ADDR_EXTENSION_INIT_2) &&
      this.#registers[ADDR_EXTENSION_INIT_2 & 0xff] === EXTENSION_INIT_2_VALUE
    ) {
      this.#initStage = 2;
    }
    return 0;
  }

  /** PRT-27/PRT-28/PRT-33/PRT-35: answers a read in 16-byte 0x21 chunks, or one error report. */
  #read(r: Extract<OutputReport, { type: 'read-memory' }>): void {
    const fail = (error: number, addressLow: number) => {
      this.#enqueue(
        this.#input({
          type: 'read-data',
          ...this.#common(),
          error,
          addressLow,
          data: new Uint8Array(),
        }),
        true,
      );
    };
    let byteAt: (i: number) => number;
    if (r.space === 'eeprom') {
      const a = r.address & 0xffff;
      if (a + r.size > EEPROM_SIZE) {
        fail(READ_ERROR_NO_SUCH_ADDRESS, a);
        return;
      }
      byteAt = (i) => this.#eeprom[a + i] ?? 0;
    } else {
      const space = r.address >> 16;
      if (ABSENT_SPACES.has(space)) {
        fail(READ_ERROR_UNAVAILABLE, r.address & 0xffff);
        return;
      }
      if (!EXTENSION_SPACES.has(space)) {
        fail(READ_ERROR_NO_SUCH_ADDRESS, r.address & 0xffff);
        return;
      }
      if (!this.extensionReady) {
        // Simulator choice: before PRT-32 init the registers are not readable in clear.
        fail(READ_ERROR_UNAVAILABLE, r.address & 0xffff);
        return;
      }
      const start = r.address & 0xff;
      const live = this.#boardBytes();
      byteAt = (i) => {
        const off = (start + i) & 0xff;
        return off <= LIVE_DATA_END ? (live[off] ?? 0) : (this.#registers[off] ?? 0);
      };
    }
    for (let at = 0; at < r.size; at += READ_CHUNK) {
      const n = Math.min(READ_CHUNK, r.size - at);
      const data = Uint8Array.from({ length: n }, (_, i) => byteAt(at + i));
      this.#enqueue(
        this.#input({
          type: 'read-data',
          ...this.#common(),
          error: 0,
          addressLow: (r.address + at) & 0xffff,
          data,
        }),
        true,
      );
    }
  }
}
