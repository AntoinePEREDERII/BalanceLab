import type { Frame, SessionStats } from '@balancelab/device';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useLiveSnapshot, type AnimationClock, type FrameSource } from './useLiveSnapshot.ts';

afterEach(cleanup);

/** An animation clock the test ticks by hand. */
function manualClock() {
  let queue: (() => void)[] = [];
  let next = 1;
  const clock: AnimationClock = {
    request: (callback) => {
      queue.push(callback);
      return next++;
    },
    cancel: () => {
      queue = [];
    },
  };
  const tick = () => {
    const run = queue;
    queue = [];
    act(() => {
      for (const callback of run) callback();
    });
  };
  return { clock, tick, pending: () => queue.length };
}

function fakeSource() {
  const listeners = new Set<(f: Frame) => void>();
  const stats: SessionStats = {
    frames: 0,
    gaps: 0,
    meanIntervalMs: null,
    maxIntervalMs: null,
    estimatedLost: 0,
    lossRate: 0,
    reconnects: 0,
  };
  const source: FrameSource = {
    onFrame: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stats,
  };
  let seq = 0;
  const emit = () => {
    const f: Frame = {
      seq: seq,
      tUs: seq * 10_000,
      raw: [0, 0, 0, 0],
      kg: [1 + seq, 1, 1, 1],
      totalKg: 4 + seq,
      cop: { xMm: 0, yMm: 0 },
      button: false,
      flags: {},
    };
    seq++;
    for (const l of listeners) l(f);
  };
  return { source, emit, listeners };
}

describe('useLiveSnapshot (MES-01, requestAnimationFrame)', () => {
  it('renders once per animation frame, however many frames arrived', () => {
    const { clock, tick } = manualClock();
    const { source, emit } = fakeSource();
    let renders = 0;
    let total: number | undefined;
    function Probe() {
      renders++;
      total = useLiveSnapshot(source, { interrupted: false, lowBattery: null }, clock)?.totalKg;
      return null;
    }
    render(<Probe />);
    const before = renders;
    for (let i = 0; i < 25; i++) emit(); // 25 reports between two animation frames
    expect(renders).toBe(before); // nothing rendered at the report rate
    tick();
    expect(renders).toBe(before + 1);
    expect(total).toBe(4 + 24); // the latest frame
    tick(); // no new frame: no render
    expect(renders).toBe(before + 1);
  });

  it('stops listening and cancels the animation frame on unmount', () => {
    const { clock, pending } = manualClock();
    const { source, listeners } = fakeSource();
    function Probe() {
      useLiveSnapshot(source, { interrupted: false, lowBattery: null }, clock);
      return null;
    }
    const { unmount } = render(<Probe />);
    expect(listeners.size).toBe(1);
    expect(pending()).toBe(1);
    unmount();
    expect(listeners.size).toBe(0);
    expect(pending()).toBe(0);
  });

  it('shows nothing without a source', () => {
    const { clock } = manualClock();
    let value: unknown = 'unset';
    function Probe() {
      value = useLiveSnapshot(null, { interrupted: false, lowBattery: null }, clock);
      return null;
    }
    render(<Probe />);
    expect(value).toBeNull();
  });
});
