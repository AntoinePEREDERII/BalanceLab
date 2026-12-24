// @vitest-environment node
import { readFileSync } from 'node:fs';
import { MEDICAL_DISCLAIMER, TRADEMARK_NOTICE } from '@balancelab/ui';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

interface ReleaseConfig {
  packages: { '.': { 'extra-files': { path: string; jsonpath: string }[] } };
}

describe('release configuration', () => {
  it('bumps every workspace crate in Cargo.lock, which builds read with --locked', () => {
    const crates = read('Cargo.lock')
      .split('[[package]]')
      .filter((entry) => entry.includes('name = "') && !entry.includes('source = "'))
      .map((entry) => /name = "([^"]+)"/.exec(entry)?.[1]);
    const config = JSON.parse(read('release-please-config.json')) as ReleaseConfig;
    const bumped = config.packages['.']['extra-files']
      .filter((file) => file.path === 'Cargo.lock')
      .map((file) => /== '([^']+)'/.exec(file.jsonpath)?.[1]);
    expect(bumped.sort()).toEqual(crates.sort());
  });

  it('starts from the version of the manifest', () => {
    const manifest = JSON.parse(read('.release-please-manifest.json')) as Record<string, string>;
    const tauri = JSON.parse(read('apps/desktop/src-tauri/tauri.conf.json')) as { version: string };
    expect(tauri.version).toBe(manifest['.']);
    expect(read('Cargo.toml')).toContain(`version = "${tauri.version}"`);
  });

  it('puts both notices, in both languages, in the release notes', () => {
    const notes = read('tools/release/release-notes.md');
    for (const text of [MEDICAL_DISCLAIMER, TRADEMARK_NOTICE]) {
      expect(notes).toContain(text.en);
      expect(notes).toContain(text.fr);
    }
  });
});
