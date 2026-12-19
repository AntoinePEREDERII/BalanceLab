/** WCAG 2.2 relative luminance and contrast ratio, for the token tests. */

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (match === null) throw new Error(`Not a #rrggbb colour: ${hex}`);
  const [r, g, b] = match.slice(1).map((part) => channel(Number.parseInt(part, 16)));
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}

/**
 * Reads the `--bl-*` colours of each `[data-theme='…']` block of tokens.css.
 * The first selector naming a theme wins, so `:root, [data-theme='light']` counts as light.
 */
export function parseThemeBlocks(css: string): Record<string, Record<string, string>> {
  const themes: Record<string, Record<string, string>> = {};
  for (const block of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const theme = /\[data-theme='(\w+)'\]/.exec(block[1] ?? '')?.[1];
    if (theme === undefined) continue;
    const tokens: Record<string, string> = {};
    for (const decl of (block[2] ?? '').matchAll(/--bl-([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
      tokens[decl[1] ?? ''] = decl[2] ?? '';
    }
    themes[theme] = tokens;
  }
  return themes;
}
