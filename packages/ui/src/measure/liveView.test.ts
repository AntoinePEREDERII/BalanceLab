// @vitest-environment node
import type { Frame } from '@balancelab/device';
import type { SessionStats } from '@balancelab/device';
import { WeighingMonitor } from '@balancelab/signal';
import { describe, expect, it } from 'vitest';
import { LiveView, qualityOf } from './liveView.ts';

const STATS: SessionStats = {
  frames: 0,
  gaps: 0,
  meanIntervalMs: null,
  maxIntervalMs: null,
  estimatedLost: 0,
  lossRate: 0,
  reconnects: 0,
};

function frame(seq: number, tMs: number, over: Partial<Frame> = {}): Frame {
  return {
    seq,
    tUs: tMs * 1000,
    raw: [0, 0, 0, 0],
    kg: [18, 17, 20, 19],
    totalKg: 74,
    cop: { xMm: seq, yMm: -seq },
    button: false,
    flags: {},
    ...over,
  };
}

describe('LiveView (MES-01)', () => {
  it('has no snapshot before the first frame', () => {
    expect(new LiveView().snapshot(STATS, { interrupted: false, lowBattery: null })).toBeNull();
  });

  it('shows the latest frame: sensors in kg, total and COP', () => {
    const view = new LiveView();
    view.push(frame(0, 0));
    view.push(frame(1, 10, { kg: [1, 2, 3, 4], totalKg: 10, cop: { xMm: 5, yMm: 6 } }));
    const s = view.snapshot(STATS, { interrupted: false, lowBattery: false });
    expect(s).toMatchObject({
      seq: 1,
      kg: [1, 2, 3, 4],
      totalKg: 10,
      cop: { xMm: 5, yMm: 6 },
      quality: 'complete',
    });
  });

  it('keeps a short COP trail: the last trailMs only, oldest first', () => {
    const view = new LiveView({ trailMs: 50 });
    for (let i = 0; i <= 10; i++) view.push(frame(i, i * 10));
    const trail = view.snapshot(STATS, { interrupted: false, lowBattery: null })?.trail;
    expect(trail?.map((p) => p.xMm)).toEqual([5, 6, 7, 8, 9, 10]);
  });

  it('breaks the trail when the COP is null (below copMinKg) or across a gap', () => {
    const view = new LiveView({ trailMs: 1000 });
    view.push(frame(0, 0));
    view.push(frame(1, 10, { cop: null, totalKg: 1 }));
    view.push(frame(2, 20));
    expect(view.snapshot(STATS, { interrupted: false, lowBattery: null })?.trail).toHaveLength(1);
    view.push(frame(3, 100, { flags: { gapBefore: true } }));
    const s = view.snapshot(STATS, { interrupted: false, lowBattery: null });
    expect(s?.trail.map((p) => p.xMm)).toEqual([3]);
  });

  it('carries the packet-loss rate and gap count from the session stats', () => {
    const view = new LiveView();
    view.push(frame(0, 0));
    const s = view.snapshot(
      { ...STATS, frames: 95, estimatedLost: 5, lossRate: 0.05, gaps: 2 },
      { interrupted: false, lowBattery: null },
    );
    expect(s).toMatchObject({ lossRate: 0.05, gaps: 2 });
  });
});

describe('LiveView weighing (MES-02)', () => {
  const ok = { interrupted: false, lowBattery: false };
  const still = (view: LiveView, fromMs: number, flags: Frame['flags'] = {}) => {
    for (let t = fromMs; t <= fromMs + 1000; t += 10) view.push(frame(t, t, { flags }));
  };

  it('locks after a still second, on the stable mean', () => {
    const view = new LiveView();
    view.push(frame(0, 0));
    expect(view.snapshot(STATS, ok)?.weighing).toMatchObject({ phase: 'measuring', locked: null });
    still(view, 10);
    const s = view.snapshot(STATS, ok);
    expect(s?.weighing.phase).toBe('locked');
    expect(s?.weighing.locked?.kg).toBeCloseTo(74, 9);
    expect(s?.weighing.locked?.quality).toBe('complete');
  });

  it('the locked weight keeps the worst of its own flag and the session flags', () => {
    const quality = (
      flags: Frame['flags'],
      context: { interrupted: boolean; lowBattery: boolean },
    ) => {
      const view = new LiveView();
      still(view, 0, flags);
      return view.snapshot(STATS, context)?.weighing.locked?.quality;
    };
    expect(quality({}, { interrupted: true, lowBattery: false })).toBe('interrupted');
    expect(quality({}, { interrupted: true, lowBattery: true })).toBe('low-battery');
    expect(quality({ clamped: true }, { interrupted: true, lowBattery: true })).toBe('clipped');
    expect(quality({ gapBefore: true }, ok)).toBe('noisy');
    expect(quality({ gapBefore: true }, { ...ok, interrupted: true })).toBe('interrupted');
  });

  it('shows the net weight and sensors after a tare', () => {
    const monitor = new WeighingMonitor();
    const view = new LiveView({ monitor });
    for (let t = 0; t <= 1000; t += 10) view.push(frame(t, t, { kg: [1, 0, 0, 0], totalKg: 1 }));
    expect(monitor.tare()).toBe(true);
    view.push(frame(1010, 1010));
    expect(view.snapshot(STATS, ok)).toMatchObject({ kg: [17, 17, 20, 19], totalKg: 73 });
  });
});

describe('qualityOf (spec §10.5, §11)', () => {
  const ok = { interrupted: false, lowBattery: false };
  it.each([
    ['complete', frame(0, 0), ok],
    ['overload', frame(0, 0, { flags: { overload: true, clamped: true } }), ok],
    ['clipped', frame(0, 0, { flags: { clamped: true, lowBattery: true } }), ok],
    ['low-battery', frame(0, 0, { flags: { lowBattery: true } }), { ...ok, interrupted: true }],
    ['low-battery', frame(0, 0), { interrupted: false, lowBattery: true }],
    ['interrupted', frame(0, 0), { interrupted: true, lowBattery: false }],
  ] as const)('%s', (flag, f, context) => {
    expect(qualityOf(f, context)).toBe(flag);
  });
});
