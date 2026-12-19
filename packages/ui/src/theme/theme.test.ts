import { afterEach, describe, expect, it } from 'vitest';
import { applyTheme, resolveTheme } from './theme.ts';

afterEach(() => {
  delete document.documentElement.dataset['theme'];
});

describe('theme', () => {
  it('follows the system unless a theme is chosen', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('marks the document root with the resolved theme', () => {
    applyTheme(document.documentElement, 'dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });
});
