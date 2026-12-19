// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MEDICAL_DISCLAIMER, TRADEMARK_NOTICE } from './index.ts';

const rules = readFileSync(
  new URL('../../../.claude/rules/medical-and-trademark.md', import.meta.url),
  'utf8',
);

describe('verbatim notices (.claude/rules/medical-and-trademark.md)', () => {
  it.each([
    ['medical EN', MEDICAL_DISCLAIMER.en],
    ['medical FR', MEDICAL_DISCLAIMER.fr],
    ['trademark EN', TRADEMARK_NOTICE.en],
    ['trademark FR', TRADEMARK_NOTICE.fr],
  ])('%s matches the rules file', (_name, text) => {
    expect(rules).toContain(text);
  });
});
