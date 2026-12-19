import type { Scheduler } from '../scheduler.ts';

interface Task {
  at: number;
  seq: number;
  run: () => void;
}

/**
 * Deterministic scheduler on a virtual clock, for tests: time moves only
 * when `advance` is called, so tests never sleep on real time.
 */
export class VirtualScheduler implements Scheduler {
  #now = 0;
  #seq = 0;
  #tasks = new Map<number, Task>();

  now(): number {
    return this.#now;
  }

  setTimeout(run: () => void, ms: number): number {
    const id = ++this.#seq;
    this.#tasks.set(id, { at: this.#now + Math.max(0, ms), seq: id, run });
    return id;
  }

  clearTimeout(handle: unknown): void {
    if (typeof handle === 'number') this.#tasks.delete(handle);
  }

  /** Number of tasks still waiting. */
  get pending(): number {
    return this.#tasks.size;
  }

  /** Moves the clock forward by `ms`, running every task that falls due, in time order. */
  advance(ms: number): void {
    const end = this.#now + ms;
    for (;;) {
      let next: [number, Task] | undefined;
      for (const entry of this.#tasks) {
        const [, task] = entry;
        if (task.at > end) continue;
        if (
          next === undefined ||
          task.at < next[1].at ||
          (task.at === next[1].at && task.seq < next[1].seq)
        ) {
          next = entry;
        }
      }
      if (next === undefined) break;
      this.#tasks.delete(next[0]);
      this.#now = next[1].at;
      next[1].run();
    }
    this.#now = end;
  }
}
