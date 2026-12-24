import type { Calibration } from '@balancelab/protocol';

/**
 * Spec §11: calibration cached per board, keyed by its Bluetooth address.
 * Storage (#storage packages) can provide a persistent implementation.
 */
export interface CalibrationCache {
  get(address: string): Calibration | undefined;
  set(address: string, calibration: Calibration): void;
}

/** In-memory cache: lives as long as the app. */
export class MemoryCalibrationCache implements CalibrationCache {
  readonly #map = new Map<string, Calibration>();

  get(address: string): Calibration | undefined {
    return this.#map.get(address.toLowerCase());
  }

  set(address: string, calibration: Calibration): void {
    this.#map.set(address.toLowerCase(), calibration);
  }
}
