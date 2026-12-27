import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Language } from './i18n/index.ts';
import { THEME_PREFERENCES, type ThemePreference } from './theme/theme.ts';

/** Display unit of weights. Values are stored and computed in kg. */
export const WEIGHT_UNITS = ['kg', 'lb'] as const;
export type WeightUnit = (typeof WEIGHT_UNITS)[number];

/** UI preferences kept on this device. No personal or health data goes here. */
export interface UiSettings {
  firstRunAccepted: boolean;
  language: Language;
  theme: ThemePreference;
  showLab: boolean;
  /**
   * Experimental Bluetooth direct on macOS (ADR-0005), off by default. The
   * desktop app passes it to the Bluetooth commands (interface on #57).
   */
  macosBluetoothDirect: boolean;
  weightUnit: WeightUnit;
  /** Developer setting (#44): the Diagnostics screen for the hardware day. Off by default. */
  showDiagnostics: boolean;
}

export interface SettingsState extends UiSettings {
  update: (patch: Partial<UiSettings>) => void;
}

const KEY = 'balancelab.ui.settings.v1';

export function loadSettings(storage: Storage, fallbackLanguage: Language): UiSettings {
  const defaults: UiSettings = {
    firstRunAccepted: false,
    language: fallbackLanguage,
    theme: 'system',
    showLab: false,
    macosBluetoothDirect: false,
    weightUnit: 'kg',
    showDiagnostics: false,
  };
  const raw = storage.getItem(KEY);
  if (raw === null) {
    return defaults;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<Record<keyof UiSettings, unknown>>;
    return {
      firstRunAccepted: parsed.firstRunAccepted === true,
      language:
        parsed.language === 'fr' || parsed.language === 'en' ? parsed.language : fallbackLanguage,
      theme: THEME_PREFERENCES.find((theme) => theme === parsed.theme) ?? 'system',
      showLab: parsed.showLab === true,
      macosBluetoothDirect: parsed.macosBluetoothDirect === true,
      weightUnit: WEIGHT_UNITS.find((unit) => unit === parsed.weightUnit) ?? 'kg',
      showDiagnostics: parsed.showDiagnostics === true,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(storage: Storage, settings: UiSettings): void {
  const {
    firstRunAccepted,
    language,
    theme,
    showLab,
    macosBluetoothDirect,
    weightUnit,
    showDiagnostics,
  } = settings;
  storage.setItem(
    KEY,
    JSON.stringify({
      firstRunAccepted,
      language,
      theme,
      showLab,
      macosBluetoothDirect,
      weightUnit,
      showDiagnostics,
    }),
  );
}

/** One store per app instance; every change is written through to storage. */
export function createSettingsStore(
  storage: Storage,
  fallbackLanguage: Language,
): StoreApi<SettingsState> {
  return createStore<SettingsState>()((set, get) => ({
    ...loadSettings(storage, fallbackLanguage),
    update: (patch) => {
      set(patch);
      saveSettings(storage, get());
    },
  }));
}
