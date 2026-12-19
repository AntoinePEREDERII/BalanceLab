import i18next, { type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { MEDICAL_DISCLAIMER, TRADEMARK_NOTICE } from './texts.ts';

export const LANGUAGES = ['en', 'fr'] as const;
export type Language = (typeof LANGUAGES)[number];

const en = {
  appName: 'BalanceLab',
  nav: {
    label: 'Main menu',
    home: 'Home',
    measure: 'Measure',
    health: 'Health/Physio',
    games: 'Games',
    controller: 'Controller',
    lab: 'Lab',
    settings: 'Settings',
    about: 'About',
  },
  placeholder: 'This screen is not built yet.',
  home: {
    intro: 'Balance and weight assessment with a board compatible with the Wii Balance Board.',
  },
  firstRun: {
    title: 'Welcome to BalanceLab',
    disclaimer: MEDICAL_DISCLAIMER.en,
    accept: 'I understand',
  },
  about: {
    disclaimer: MEDICAL_DISCLAIMER.en,
    trademark: TRADEMARK_NOTICE.en,
    license: 'Open-source software under the MIT license.',
  },
  settings: {
    language: 'Language',
    showLab: 'Show the experimental Lab',
  },
};

type Texts = typeof en;

const fr: Texts = {
  appName: 'BalanceLab',
  nav: {
    label: 'Menu principal',
    home: 'Accueil',
    measure: 'Mesure',
    health: 'Santé/Kiné',
    games: 'Jeux',
    controller: 'Manette',
    lab: 'Labo',
    settings: 'Réglages',
    about: 'À propos',
  },
  placeholder: "Cet écran n'est pas encore construit.",
  home: {
    intro:
      "Évaluation de l'équilibre et du poids avec une planche compatible avec la Wii Balance Board.",
  },
  firstRun: {
    title: 'Bienvenue dans BalanceLab',
    disclaimer: MEDICAL_DISCLAIMER.fr,
    accept: "J'ai compris",
  },
  about: {
    disclaimer: MEDICAL_DISCLAIMER.fr,
    trademark: TRADEMARK_NOTICE.fr,
    license: 'Logiciel libre sous licence MIT.',
  },
  settings: {
    language: 'Langue',
    showLab: 'Afficher le Labo expérimental',
  },
};

export const resources = { en: { translation: en }, fr: { translation: fr } } as const;

/** Creates an isolated i18next instance, so tests and apps never share state. */
export function createI18n(language: Language): i18n {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    lng: language,
    fallbackLng: 'en',
    resources,
    initAsync: false,
    interpolation: { escapeValue: false },
  });
  return instance;
}

/** Picks French for French-speaking browsers, English otherwise. */
export function detectLanguage(navigatorLanguage: string | undefined): Language {
  return navigatorLanguage?.toLowerCase().startsWith('fr') === true ? 'fr' : 'en';
}
