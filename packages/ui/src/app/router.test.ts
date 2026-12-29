import { describe, expect, it } from 'vitest';
import { hrefFor, screenFromHash } from './router.ts';

describe('hash router', () => {
  it('maps hashes to visible screens', () => {
    expect(screenFromHash('#/measure', false)).toBe('measure');
    expect(screenFromHash('#/settings', false)).toBe('settings');
    expect(hrefFor('games')).toBe('#/games');
  });

  it('falls back to home for empty, unknown or hidden screens', () => {
    expect(screenFromHash('', false)).toBe('home');
    expect(screenFromHash('#/', false)).toBe('home');
    expect(screenFromHash('#/nope', false)).toBe('home');
    expect(screenFromHash('#/lab', false)).toBe('home');
    expect(screenFromHash('#/lab', true)).toBe('lab');
  });

  it('shows diagnostics only behind the developer setting (#44)', () => {
    expect(screenFromHash('#/diagnostics', true)).toBe('home');
    expect(screenFromHash('#/diagnostics', false, true)).toBe('diagnostics');
  });
});
