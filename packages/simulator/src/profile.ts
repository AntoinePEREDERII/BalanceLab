/**
 * Board profile of the virtual board (spec §9, level 1). Every value that
 * the dossier marks `verify` or `research` is a field here, so J+21 can tune
 * it without code changes (CLAUDE.md, "Facts versus memory").
 */
import type { Calibration, Quad } from '@balancelab/protocol';
import type { TimingModel } from './timing.ts';

export interface BoardProfile {
  /** PRT-02: Bluetooth / HID name. */
  name: string;
  /** PRT-03 (probable): HID vendor ID. Never enough to identify the board alone. */
  vendorId: number;
  /** PRT-03 (probable): HID product ID, shared with the Wii Remote. */
  productId: number;
  /** Bluetooth address reported by the transport. Synthetic by default. */
  address: string;
  /** PRT-05: calibration points. The default is synthetic, not from a real board. */
  calibration: Calibration;
  /** PRT-34: bytes at 0xA40020 (unknown, seen 0x01) and 0xA40021 (reference battery, seen 0x69). */
  calibrationHeader: [number, number];
  /** PRT-34/PRT-19: reference temperature at 0xA40060, then the unknown byte at 0xA40061. */
  reference: [number, number];
  /** Sensor gain error per sensor, applied to the ideal raw value above c0. 1 = none. */
  gain: Quad<number>;
  /** Sensor offset error per sensor, in raw counts. 0 = none. */
  offset: Quad<number>;
  /** PRT-08 (verify): extension byte 8. */
  temperatureRaw: number;
  /** PRT-08/PRT-20 (verify, research): extension byte 10. */
  batteryRaw: number;
  /** PRT-26 (verify): status `VV` byte. */
  statusBattery: number;
  /** PRT-26: status flag 0x01, battery nearly empty. */
  batteryLow: boolean;
  /** PRT-36 (research): delay before the board answers an output report, in ms. */
  responseDelayMs: number;
  /** PRT-15: mean interval between data reports, in ms, when `timing` is null. */
  sampleIntervalMs: number;
  /** PRT-15: each interval is drawn uniformly in ±jitter around the mean (seeded). */
  sampleJitterMs: number;
  /** PRT-15, level 2: an interval model (regimes and clusters); null = the fixed interval above. */
  timing: TimingModel | null;
  /**
   * Lost data reports (Gilbert–Elliott, seeded, per sample): `probability` of a single loss
   * in the good state; `burstEnter` starts a burst, during which every report is lost, and
   * `burstExit` ends it (mean burst length 1 / burstExit). Acks and status reports are kept.
   */
  loss: { probability: number; burstEnter: number; burstExit: number };
  /** Radio dropouts, in ms from power-on: no data reports, the board stays powered. */
  dropouts: { startMs: number; durationMs: number }[];
  /** Sensor offset drift, in raw counts per minute from power-on, per sensor. */
  offsetDriftRawPerMin: Quad<number>;
  /** PRT-19 (research): drift of extension byte 8, in raw steps per minute. */
  temperatureDriftRawPerMin: number;
  /** PRT-20 (research): drain of extension byte 10 and of the status `VV`, per minute. */
  batteryDrainRawPerMin: number;
  /** PRT-26: the low-battery flag turns on when byte 10 falls below this; null = `batteryLow`. */
  lowBatteryRaw: number | null;
  /** Standard deviation of the raw sensor noise, in counts (seeded). */
  noiseRaw: number;
  /** PRT-33 (verify): data reports pause while a memory read is answered. */
  suspendDataDuringRead: boolean;
  /** PRT-37 (research): power off after this long without an output report or button event; null = never. */
  idlePowerOffMs: number | null;
}

/** Synthetic calibration: about 100 counts per kg, slightly different per sensor. */
const SYNTHETIC_CALIBRATION: Calibration = {
  kg0: [1500, 1600, 1550, 1650],
  kg17: [3200, 3290, 3255, 3340],
  kg34: [4910, 4985, 4965, 5040],
};

export const DEFAULT_PROFILE: Readonly<BoardProfile> = {
  name: 'Nintendo RVL-WBC-01',
  vendorId: 0x057e,
  productId: 0x0306,
  address: '02:00:00:00:00:01',
  calibration: SYNTHETIC_CALIBRATION,
  calibrationHeader: [0x01, 0x69],
  reference: [0x1a, 0x01],
  gain: [1, 1, 1, 1],
  offset: [0, 0, 0, 0],
  temperatureRaw: 0x1a,
  batteryRaw: 0x83,
  statusBattery: 0xc0,
  batteryLow: false,
  responseDelayMs: 2,
  sampleIntervalMs: 10,
  sampleJitterMs: 0,
  timing: null,
  loss: { probability: 0, burstEnter: 0, burstExit: 1 },
  dropouts: [],
  offsetDriftRawPerMin: [0, 0, 0, 0],
  temperatureDriftRawPerMin: 0,
  batteryDrainRawPerMin: 0,
  lowBatteryRaw: null,
  noiseRaw: 0,
  suspendDataDuringRead: true,
  idlePowerOffMs: null,
};

/** A profile with some fields replaced. */
export function makeProfile(overrides: Partial<BoardProfile> = {}): BoardProfile {
  return { ...DEFAULT_PROFILE, ...overrides };
}

/**
 * Inverse of the PRT-06 conversion for one sensor: the raw value an ideal
 * sensor gives for `kg`. Negative loads go below c0, loads above 34 kg
 * extend the upper segment, as in the conversion.
 */
export function rawFromKg(kg: number, c0: number, c17: number, c34: number): number {
  return kg < 17 ? c0 + (kg * (c17 - c0)) / 17 : c17 + ((kg - 17) * (c34 - c17)) / 17;
}
