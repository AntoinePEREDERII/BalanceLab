// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { resources } from '../i18n/index.ts';
import {
  FAILURE_ADVICE,
  PAIRING_FAILURES,
  STAGES,
  initialPairing,
  pairingReducer,
  stageOf,
  toPairingFailure,
} from './pairing.ts';

describe('toPairingFailure', () => {
  it('reads the bluetooth NativeError of the #57 interface', () => {
    expect(
      toPairingFailure({
        kind: 'bluetooth',
        command: 'bt_pair',
        failure: 'authentication-failed',
        advice: ['remove-board-in-settings', 'press-sync-and-retry', 'use-link'],
        remedy: 'retryWithSync',
        message: 'every PIN was refused',
        diagnostics: [{ tMs: 12, event: 'auth host-address-reversed attempt 1: refused' }],
      }),
    ).toEqual({
      failure: 'authentication-failed',
      advice: ['remove-board-in-settings', 'press-sync-and-retry', 'use-link'],
      diagnostics: [{ tMs: 12, event: 'auth host-address-reversed attempt 1: refused' }],
    });
  });

  it('falls back to the Rust advice table when advice is missing (PairingFailure::advice)', () => {
    expect(toPairingFailure({ kind: 'bluetooth', failure: 'no-adapter' }).advice).toEqual([
      'check-adapter',
      'use-link',
    ]);
    expect(toPairingFailure({ kind: 'bluetooth', failure: 'hid-device-timeout' }).advice).toEqual([
      'press-sync-and-retry',
      'use-link',
    ]);
    expect(toPairingFailure({ kind: 'bluetooth', failure: 'cancelled' }).advice).toEqual([]);
  });

  it('drops advice ids it does not know', () => {
    expect(
      toPairingFailure({ kind: 'bluetooth', failure: 'no-adapter', advice: ['reboot', 'use-link'] })
        .advice,
    ).toEqual(['use-link']);
  });

  it('treats an abort as a cancel and anything else as unexpected', () => {
    expect(toPairingFailure(new DOMException('stop', 'AbortError')).failure).toBe('cancelled');
    const unexpected = toPairingFailure(new Error('boom'));
    expect(unexpected.failure).toBe('unexpected');
    expect(unexpected.advice).toEqual(['press-sync-and-retry', 'use-link']);
  });
});

describe('pairingReducer', () => {
  it('runs through the steps to paired', () => {
    let state = pairingReducer(initialPairing, { type: 'start' });
    expect(state.phase).toBe('running');
    state = pairingReducer(state, { type: 'step', step: { step: 'scanning', round: 2 } });
    state = pairingReducer(state, {
      type: 'step',
      step: { step: 'authenticating', pinSource: 'host-address-reversed', attempt: 1 },
    });
    expect(state.step).toEqual({
      step: 'authenticating',
      pinSource: 'host-address-reversed',
      attempt: 1,
    });
    state = pairingReducer(state, {
      type: 'success',
      outcome: { pinSource: 'host-address-reversed', authAttempts: 1, diagnostics: [] },
    });
    expect(state.phase).toBe('paired');
  });

  it('ignores steps that arrive after the end', () => {
    const failed = pairingReducer(pairingReducer(initialPairing, { type: 'start' }), {
      type: 'fail',
      error: { kind: 'bluetooth', failure: 'no-adapter' },
    });
    expect(pairingReducer(failed, { type: 'step', step: { step: 'paired' } })).toBe(failed);
  });

  it('goes back to the start on cancel, and to failed otherwise', () => {
    const running = pairingReducer(initialPairing, { type: 'start' });
    expect(
      pairingReducer(running, { type: 'fail', error: new DOMException('x', 'AbortError') }).phase,
    ).toBe('idle');
    const failed = pairingReducer(running, {
      type: 'fail',
      error: { kind: 'bluetooth', failure: 'board-not-found' },
    });
    expect(failed.phase).toBe('failed');
    expect(failed.failure?.failure).toBe('board-not-found');
  });

  it('maps every step to one of the four stages shown', () => {
    expect(STAGES).toEqual(['scan', 'authenticate', 'enableHid', 'waitHid']);
    expect(stageOf({ step: 'scanning', round: 1 })).toBe('scan');
    expect(stageOf({ step: 'found' })).toBe('scan');
    expect(stageOf({ step: 'removingStale' })).toBe('authenticate');
    expect(stageOf({ step: 'authenticating', pinSource: 'x', attempt: 1 })).toBe('authenticate');
    expect(stageOf({ step: 'enablingHidService' })).toBe('enableHid');
    expect(stageOf({ step: 'waitingForHid' })).toBe('waitHid');
    expect(stageOf({ step: 'paired' })).toBe('waitHid');
  });
});

describe('pairing texts', () => {
  for (const language of ['en', 'fr'] as const) {
    const texts = resources[language].translation.pairing;
    it(`${language}: has a text for every failure, advice id and stage`, () => {
      for (const failure of [...PAIRING_FAILURES, 'unexpected'] as const) {
        expect(texts.failure[failure], failure).toMatch(/\S/);
      }
      for (const advice of FAILURE_ADVICE) expect(texts.advice[advice], advice).toMatch(/\S/);
      for (const stage of STAGES) expect(texts.stage[stage], stage).toMatch(/\S/);
    });
  }
});
