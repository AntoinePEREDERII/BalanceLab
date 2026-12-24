/**
 * Bluetooth pairing assistant model (issue #68). Types follow the interface
 * that T4 posted on #57, which maps one-to-one onto `bl_native_bt::Pairer`
 * (`PairingStep`, `PairingFailure`, `FailureAdvice`). The UI never calls
 * Tauri: the desktop app injects a `PairingBridge`.
 */

export type PairingStep =
  | { step: 'scanning'; round: number }
  | { step: 'found' }
  | { step: 'removingStale' }
  | { step: 'authenticating'; pinSource: string; attempt: number }
  | { step: 'enablingHidService' }
  | { step: 'waitingForHid' }
  | { step: 'paired' };

export interface DiagnosticLine {
  tMs: number;
  event: string;
}

export interface PairingOutcome {
  pinSource: string | null;
  authAttempts: number;
  diagnostics: DiagnosticLine[];
}

export interface PairingOptions {
  onStep: (step: PairingStep) => void;
  signal: AbortSignal;
}

export interface PairingBridge {
  /** Resolves when paired; rejects with the `bluetooth` NativeError, or an AbortError. */
  pair(options: {
    onStep: (step: PairingStep) => void;
    signal: AbortSignal;
  }): Promise<PairingOutcome>;
}

/** `PairingFailure::as_str()` of crates/bl-native-bt. */
export const PAIRING_FAILURES = [
  'no-adapter',
  'board-not-found',
  'authentication-failed',
  'hid-service-failed',
  'hid-device-timeout',
  'cancelled',
] as const;
export type PairingFailureId = (typeof PAIRING_FAILURES)[number] | 'unexpected';

/** `FailureAdvice::as_str()` of crates/bl-native-bt. */
export const FAILURE_ADVICE = [
  'check-adapter',
  'press-sync-and-retry',
  'remove-board-in-settings',
  'not-a-balance-board',
  'use-link',
] as const;
export type FailureAdviceId = (typeof FAILURE_ADVICE)[number];

/**
 * Same table as `PairingFailure::advice()`, used when an error arrives
 * without its advice list (the macOS path reports a remedy only).
 */
const DEFAULT_ADVICE: Record<PairingFailureId, FailureAdviceId[]> = {
  'no-adapter': ['check-adapter', 'use-link'],
  'board-not-found': ['press-sync-and-retry', 'use-link'],
  'authentication-failed': ['remove-board-in-settings', 'press-sync-and-retry', 'use-link'],
  'hid-service-failed': ['remove-board-in-settings', 'press-sync-and-retry', 'use-link'],
  'hid-device-timeout': ['press-sync-and-retry', 'use-link'],
  cancelled: [],
  unexpected: ['press-sync-and-retry', 'use-link'],
};

export interface PairingFailure {
  failure: PairingFailureId;
  advice: FailureAdviceId[];
  diagnostics: DiagnosticLine[];
}

function isDiagnosticLine(value: unknown): value is DiagnosticLine {
  if (typeof value !== 'object' || value === null) return false;
  const line = value as Record<string, unknown>;
  return typeof line['tMs'] === 'number' && typeof line['event'] === 'string';
}

export function toPairingFailure(error: unknown): PairingFailure {
  if (error instanceof DOMException && error.name === 'AbortError') {
    return { failure: 'cancelled', advice: [], diagnostics: [] };
  }
  const record =
    typeof error === 'object' && error !== null ? (error as Record<string, unknown>) : {};
  const failure =
    record['kind'] === 'bluetooth'
      ? (PAIRING_FAILURES.find((id) => id === record['failure']) ?? 'unexpected')
      : 'unexpected';
  const rawAdvice = record['advice'];
  const advice = Array.isArray(rawAdvice)
    ? FAILURE_ADVICE.filter((id) => rawAdvice.includes(id)).sort(
        (a, b) => rawAdvice.indexOf(a) - rawAdvice.indexOf(b),
      )
    : DEFAULT_ADVICE[failure];
  const rawDiagnostics = record['diagnostics'];
  const diagnostics = Array.isArray(rawDiagnostics) ? rawDiagnostics.filter(isDiagnosticLine) : [];
  return { failure, advice, diagnostics };
}

/** The four stages shown to the person; steps are details inside them. */
export const STAGES = ['scan', 'authenticate', 'enableHid', 'waitHid'] as const;
export type Stage = (typeof STAGES)[number];

export function stageOf(step: PairingStep): Stage {
  switch (step.step) {
    case 'scanning':
    case 'found':
      return 'scan';
    case 'removingStale':
    case 'authenticating':
      return 'authenticate';
    case 'enablingHidService':
      return 'enableHid';
    case 'waitingForHid':
    case 'paired':
      return 'waitHid';
  }
}

export interface PairingState {
  phase: 'idle' | 'running' | 'paired' | 'failed';
  step: PairingStep | undefined;
  outcome: PairingOutcome | undefined;
  failure: PairingFailure | undefined;
}

export type PairingAction =
  | { type: 'start' }
  | { type: 'step'; step: PairingStep }
  | { type: 'success'; outcome: PairingOutcome }
  | { type: 'fail'; error: unknown };

export const initialPairing: PairingState = {
  phase: 'idle',
  step: undefined,
  outcome: undefined,
  failure: undefined,
};

export function pairingReducer(state: PairingState, action: PairingAction): PairingState {
  switch (action.type) {
    case 'start':
      return { ...initialPairing, phase: 'running' };
    case 'step':
      return state.phase === 'running' ? { ...state, step: action.step } : state;
    case 'success':
      return state.phase === 'running'
        ? { ...state, phase: 'paired', outcome: action.outcome }
        : state;
    case 'fail': {
      if (state.phase !== 'running') return state;
      const failure = toPairingFailure(action.error);
      return failure.failure === 'cancelled'
        ? initialPairing
        : { ...state, phase: 'failed', failure };
    }
  }
}
