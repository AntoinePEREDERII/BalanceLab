// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const tauriDir = new URL('../src-tauri/', import.meta.url);
const config = JSON.parse(readFileSync(new URL('tauri.conf.json', tauriDir), 'utf8')) as {
  bundle: { macOS?: { files?: Record<string, string> } };
};
const plist = readFileSync(new URL('Info.plist', tauriDir), 'utf8');

describe('macOS bundle localisation (#58)', () => {
  const files = config.bundle.macOS?.files ?? {};
  const source = files['Resources/fr.lproj/InfoPlist.strings'];

  it('copies the French InfoPlist.strings into the bundle', () => {
    expect(source).toBeDefined();
    expect(existsSync(new URL(source ?? '', tauriDir))).toBe(true);
  });

  it('declares French among the bundle localisations', () => {
    expect(plist).toMatch(/<key>CFBundleLocalizations<\/key>\s*<array>[\s\S]*<string>fr<\/string>/);
  });

  it('translates every usage description that Info.plist declares', () => {
    const strings = readFileSync(new URL(source ?? '', tauriDir), 'utf8');
    const keys = [...plist.matchAll(/<key>(NS\w+UsageDescription)<\/key>/g)].map((m) => m[1]);
    expect(keys).toContain('NSBluetoothAlwaysUsageDescription');
    for (const key of keys) {
      expect(strings).toMatch(new RegExp(`^"${key ?? ''}" = ".+";$`, 'm'));
    }
  });
});
