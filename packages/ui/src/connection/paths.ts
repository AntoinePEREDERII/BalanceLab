/**
 * Connection paths (spec §7.1), in priority order: the Link first, then
 * Bluetooth direct, then the simulator and replay, which are always there.
 * The app shell passes the paths it can build; the UI never knows more about
 * a transport than its kind and `info` (CLAUDE.md, invariant 1).
 */
import type { Transport } from '@balancelab/transport';

export const PATH_IDS = ['link', 'bluetooth', 'simulator', 'replay'] as const;
export type PathId = (typeof PATH_IDS)[number];

/** Why a path cannot be used here. Each reason has a user-facing text. */
export const UNAVAILABLE_REASONS = [
  /** Web Serial or WebHID missing: Firefox and Safari get the simulator only (spec §7.4). */
  'browser-unsupported',
  /** The path needs the desktop app. */
  'desktop-only',
  /** The adapter exists in the plan but not in this build yet. */
  'not-in-this-version',
  /** macOS Bluetooth direct is behind a setting (spec §7.3, #58). */
  'setting-off',
] as const;
export type UnavailableReason = (typeof UNAVAILABLE_REASONS)[number];

export type PathAvailability =
  { available: true } | { available: false; reason: UnavailableReason };

/** One thing to pick before connecting, such as a serial port. */
export interface PathChoice {
  id: string;
  label: string;
  /** Likely the right one, such as a known Link bridge: preselected. */
  recommended?: boolean;
}

export interface ConnectionPath {
  id: PathId;
  availability: PathAvailability;
  /** Replay needs a `.blrec` file; the screen shows a file picker for it. */
  needsFile?: boolean;
  /** What the person can pick before connecting, such as the serial ports (#117). */
  listChoices?: () => Promise<PathChoice[]>;
  /**
   * Builds a fresh, closed transport, with the chosen file or choice. May throw
   * a `ConnectionProblemError`.
   */
  createTransport: (file?: Blob, choice?: string) => Transport | Promise<Transport>;
}

/** Sorts paths in spec §7.1 order, whatever order the shell passed them in. */
export function sortPaths(paths: readonly ConnectionPath[]): ConnectionPath[] {
  return [...paths].sort((a, b) => PATH_IDS.indexOf(a.id) - PATH_IDS.indexOf(b.id));
}
