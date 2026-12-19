import { describe, expect, it } from 'vitest';
import { detectLanguage } from './i18n/index.ts';
import { loadSettings, saveSettings } from './settings.ts';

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
      showLab: false,
    });
  });

  it('round-trips through storage', () => {
    const storage = memoryStorage();
    saveSettings(storage, { firstRunAccepted: true, language: 'fr', showLab: true });
    expect(loadSettings(storage, 'en')).toEqual({
      firstRunAccepted: true,
      language: 'fr',
      showLab: true,
    });
  });

  it('ignores corrupt or unknown values', () => {
    expect(loadSettings(memoryStorage('{not json'), 'en').firstRunAccepted).toBe(false);
    expect(loadSettings(memoryStorage('{"language":"de"}'), 'en').language).toBe('en');
  });

  it('detects French browsers', () => {
    expect(detectLanguage('fr-FR')).toBe('fr');
    expect(detectLanguage('en-GB')).toBe('en');
    expect(detectLanguage(undefined)).toBe('en');
  });
});
