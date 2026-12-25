// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { desktopSimulator } from './simulator.ts';

describe('desktop simulator panel (#23)', () => {
  it('is absent from production builds', () => {
    expect(desktopSimulator(false)).toBeUndefined();
  });

  it('exists in dev mode', () => {
    expect(desktopSimulator(true)?.path.id).toBe('simulator');
  });
});
