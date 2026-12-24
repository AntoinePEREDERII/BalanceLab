/**
 * Reads Frames at the report rate into a LiveView, and renders at most once
 * per animation frame (MES-01: rendering is decoupled from the report rate).
 */
import type { Frame, SessionStats } from '@balancelab/device';
import { useEffect, useRef, useState } from 'react';
import { LiveView, type LiveContext, type LiveSnapshot } from './liveView.ts';

/** What the hook needs from a BoardSession. */
export interface FrameSource {
  onFrame: (listener: (frame: Frame) => void) => () => void;
  readonly stats: SessionStats;
}

export interface AnimationClock {
  request: (callback: () => void) => number;
  cancel: (handle: number) => void;
}

const browserClock: AnimationClock = {
  request: (callback) => window.requestAnimationFrame(callback),
  cancel: (handle) => {
    window.cancelAnimationFrame(handle);
  },
};

export function useLiveSnapshot(
  source: FrameSource | null,
  context: LiveContext,
  clock: AnimationClock = browserClock,
): LiveSnapshot | null {
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
  const contextRef = useRef(context);
  contextRef.current = context;

  useEffect(() => {
    setSnapshot(null);
    if (source === null) return;
    const view = new LiveView();
    const unsubscribe = source.onFrame((frame) => {
      view.push(frame); // no React work at the report rate
    });
    let shown = -1;
    let shownKey: string | null = null;
    let handle = 0;
    const tick = () => {
      const next = view.snapshot(source.stats, contextRef.current);
      const key = next === null ? null : `${next.quality}|${String(next.button)}`;
      if (next !== null && (next.seq !== shown || key !== shownKey)) {
        shown = next.seq;
        shownKey = key;
        setSnapshot(next);
      }
      handle = clock.request(tick);
    };
    handle = clock.request(tick);
    return () => {
      unsubscribe();
      clock.cancel(handle);
    };
  }, [source, clock]);

  return snapshot;
}
