// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, parseThemeBlocks } from './contrast.ts';

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');
const themes = parseThemeBlocks(css);

/** WCAG 2.2 AA: 4.5:1 for text (1.4.3), 3:1 for UI components and focus (1.4.11). */
const TEXT_PAIRS: [string, string][] = [
  ['fg', 'bg'],
  ['fg', 'surface'],
  ['fg', 'surface-muted'],
  ['fg-muted', 'bg'],
  ['fg-muted', 'surface'],
  ['fg-muted', 'surface-muted'],
  ['primary', 'bg'],
  ['primary', 'surface'],
  ['primary-fg', 'primary'],
  ['info', 'info-bg'],
  ['success', 'success-bg'],
  ['warning', 'warning-bg'],
  ['danger', 'danger-bg'],
];
const UI_PAIRS: [string, string][] = [
  ['border-strong', 'surface'],
  ['border-strong', 'bg'],
  ['focus', 'bg'],
  ['focus', 'surface'],
];

describe('contrastRatio', () => {
  it('matches the WCAG reference values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    // #767676 on white is the classic 4.54:1 grey.
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });
});

describe('design tokens (tokens.css)', () => {
  it('defines a light and a dark theme with the same tokens', () => {
    expect(Object.keys(themes).sort()).toEqual(['dark', 'light']);
    expect(Object.keys(themes['dark'] ?? {}).sort()).toEqual(
      Object.keys(themes['light'] ?? {}).sort(),
    );
  });

  for (const theme of ['light', 'dark']) {
    const tokens = themes[theme] ?? {};
    const color = (name: string) => {
      const value = tokens[name];
      if (value === undefined) throw new Error(`--bl-${name} missing in ${theme}`);
      return value;
    };

    it.each(TEXT_PAIRS)(`${theme}: text %s on %s reaches 4.5:1`, (fg, bg) => {
      expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(4.5);
    });

    it.each(UI_PAIRS)(`${theme}: component %s on %s reaches 3:1`, (fg, bg) => {
      expect(contrastRatio(color(fg), color(bg))).toBeGreaterThanOrEqual(3);
    });
  }
});
