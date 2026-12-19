import type { Language } from './i18n/index.ts';

/** UI preferences kept on this device. No personal or health data goes here. */
export interface UiSettings {
  firstRunAccepted: boolean;
  language: Language;
  showLab: boolean;
}

const KEY = 'balancelab.ui.settings.v1';

export function loadSettings(storage: Storage, fallbackLanguage: Language): UiSettings {
  const defaults: UiSettings = {
    firstRunAccepted: false,
    language: fallbackLanguage,
    showLab: false,
  };
  const raw = storage.getItem(KEY);
  if (raw === null) {
    return defaults;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<UiSettings>;
    return {
      firstRunAccepted: parsed.firstRunAccepted === true,
      language:
        parsed.language === 'fr' || parsed.language === 'en' ? parsed.language : fallbackLanguage,
      showLab: parsed.showLab === true,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(storage: Storage, settings: UiSettings): void {
  storage.setItem(KEY, JSON.stringify(settings));
}
