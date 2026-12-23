// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { resources } from './index.ts';

function leaves(value: unknown, prefix = ''): [string, unknown][] {
  if (typeof value !== 'object' || value === null) return [[prefix, value]];
  return Object.entries(value).flatMap(([key, child]) =>
    leaves(child, prefix === '' ? key : `${prefix}.${key}`),
  );
}

describe('i18n resources', () => {
  const en = new Map(leaves(resources.en.translation));
  const fr = new Map(leaves(resources.fr.translation));

  it('has the same keys in French and English', () => {
    expect([...fr.keys()].sort()).toEqual([...en.keys()].sort());
  });

  it('has no empty string', () => {
    for (const [key, value] of [...en, ...fr]) {
      expect(typeof value === 'string' && value.trim() !== '', key).toBe(true);
    }
  });
});
