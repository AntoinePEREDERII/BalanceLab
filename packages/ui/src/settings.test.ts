import { describe, expect, it } from 'vitest';
import { detectLanguage } from './i18n/index.ts';
import { createSettingsStore, loadSettings, saveSettings } from './settings.ts';

function memoryStorage(initial?: string): Storage {
  const map = new Map<string, string>();
  if (initial !== undefined) map.set('balancelab.ui.settings.v1', initial);
  return {
    get length() {
      return map.size;
    },
    clear: () => {
      map.clear();
    },
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('settings', () => {
  it('defaults to the fallback language, first run pending and Lab hidden', () => {
    expect(loadSettings(memoryStorage(), 'fr')).toEqual({
      firstRunAccepted: false,
      language: 'fr',
      theme: 'system',
      showLab: false,
      macosBluetoothDirect: false,
      weightUnit: 'kg',
      showDiagnostics: false,
    });
  });

  it('round-trips through storage', () => {
    const storage = memoryStorage();
    saveSettings(storage, {
      firstRunAccepted: true,
      language: 'fr',
      theme: 'dark',
      showLab: true,
      macosBluetoothDirect: true,
      weightUnit: 'lb',
      showDiagnostics: true,
    });
    expect(loadSettings(storage, 'en')).toEqual({
      firstRunAccepted: true,
      language: 'fr',
      theme: 'dark',
      showLab: true,
      macosBluetoothDirect: true,
      weightUnit: 'lb',
      showDiagnostics: true,
    });
  });

  it('ignores corrupt or unknown values', () => {
    expect(loadSettings(memoryStorage('{not json'), 'en').firstRunAccepted).toBe(false);
    expect(loadSettings(memoryStorage('{"language":"de"}'), 'en').language).toBe('en');
    expect(loadSettings(memoryStorage('{"theme":"neon"}'), 'en').theme).toBe('system');
    expect(loadSettings(memoryStorage('{"weightUnit":"stone"}'), 'en').weightUnit).toBe('kg');
    expect(
      loadSettings(memoryStorage('{"macosBluetoothDirect":"yes"}'), 'en').macosBluetoothDirect,
    ).toBe(false);
  });

  it('keeps settings saved before the theme existed', () => {
    const settings = loadSettings(
      memoryStorage('{"firstRunAccepted":true,"language":"fr","showLab":true}'),
      'en',
    );
    expect(settings).toEqual({
      firstRunAccepted: true,
      language: 'fr',
      theme: 'system',
      showLab: true,
      macosBluetoothDirect: false,
      weightUnit: 'kg',
      showDiagnostics: false,
    });
  });

  it('writes every store update through to storage', () => {
    const storage = memoryStorage();
    const store = createSettingsStore(storage, 'en');
    store.getState().update({ theme: 'dark', showLab: true });
    expect(store.getState().theme).toBe('dark');
    expect(loadSettings(storage, 'en')).toMatchObject({ theme: 'dark', showLab: true });
  });

  it('detects French browsers', () => {
    expect(detectLanguage('fr-FR')).toBe('fr');
    expect(detectLanguage('en-GB')).toBe('en');
    expect(detectLanguage(undefined)).toBe('en');
  });
});
