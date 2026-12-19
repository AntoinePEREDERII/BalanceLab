import { afterEach, describe, expect, it, vi } from 'vitest';
import { realScheduler } from './scheduler.ts';

afterEach(() => {
  vi.useRealTimers();
});

describe('realScheduler', () => {
  it('uses the global timers and a monotonic clock', () => {
    vi.useFakeTimers();
    const ran: number[] = [];
    const t0 = realScheduler.now();
    realScheduler.setTimeout(() => ran.push(1), 10);
    const cancelled = realScheduler.setTimeout(() => ran.push(2), 10);
    realScheduler.clearTimeout(cancelled);
    vi.advanceTimersByTime(10);
    expect(ran).toEqual([1]);
    expect(realScheduler.now()).toBeGreaterThanOrEqual(t0 + 10);
  });
});
