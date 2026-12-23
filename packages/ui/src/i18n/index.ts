import i18next, { type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { MEDICAL_DISCLAIMER, TRADEMARK_NOTICE } from './texts.ts';

export const LANGUAGES = ['en', 'fr'] as const;
export type Language = (typeof LANGUAGES)[number];

const en = {
  appName: 'BalanceLab',
  skipToContent: 'Skip to content',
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
    modules: 'Modules',
    open: 'Open',
    measure: 'Live sensors, weight and centre of pressure.',
    health: 'Standardised balance tests and progress over sessions.',
    games: 'Short balance games for exercises.',
    controller: 'Use the board as a game controller.',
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
    display: 'Display',
    language: 'Language',
    languageNames: { en: 'English', fr: 'Français' },
    theme: 'Theme',
    themes: { system: 'System', light: 'Light', dark: 'Dark' },
    experimental: 'Experimental',
    showLab: 'Show the experimental Lab',
    macosBluetoothDirect: 'Experimental: Bluetooth direct on macOS',
    macosBluetoothDirectHint: 'The BalanceLab Link is the recommended way to connect on macOS.',
  },
  bluetoothError: {
    link: 'BalanceLab Link',
    useLinkHint:
      'The BalanceLab Link works on every computer and is the recommended way to connect.',
    openSettings: 'Open Settings',
    enableSetting: {
      title: 'Bluetooth direct is turned off',
      body: 'Turn on "Experimental: Bluetooth direct on macOS" in Settings, then try again.',
    },
    grantPermission: {
      title: 'BalanceLab may not use Bluetooth',
      body: 'Open System Settings → Privacy & Security → Bluetooth, allow BalanceLab, then try again.',
    },
    turnBluetoothOn: {
      title: 'Bluetooth is off',
      body: 'Turn Bluetooth on in the Control Centre or in System Settings → Bluetooth, then try again.',
    },
    retryWithSync: {
      title: 'The board did not answer',
      body: 'Press the SYNC button of the board, then try again right away.',
    },
    reconnect: {
      title: 'The connection was lost',
      body: 'BalanceLab tries to reconnect. Check that the board is on and within a few metres.',
    },
    useLink: {
      title: 'Bluetooth direct does not work here',
      body: 'This Mac could not keep a direct connection with the board.',
    },
  },
  quality: {
    label: 'Quality',
    complete: 'Complete',
    interrupted: 'Interrupted',
    noisy: 'Noisy',
    'low-battery': 'Low battery',
    clipped: 'Clipped',
    overload: 'Overload',
  },
  error: {
    title: 'Something went wrong',
    body: 'This screen stopped because of an unexpected error. You can copy the diagnostics below and attach them to a bug report; they contain no personal data.',
    diagnostics: 'Diagnostics',
    copy: 'Copy diagnostics',
    copied: 'Copied.',
    copyFailed: 'Copy failed. Select the text and copy it by hand.',
    reload: 'Reload',
  },
};

type Texts = typeof en;

const fr: Texts = {
  appName: 'BalanceLab',
  skipToContent: 'Aller au contenu',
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
    modules: 'Modules',
    open: 'Ouvrir',
    measure: 'Capteurs en direct, poids et centre de pression.',
    health: "Tests d'équilibre standardisés et suivi entre les séances.",
    games: "Petits jeux d'équilibre pour les exercices.",
    controller: 'Utiliser la planche comme manette de jeu.',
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
    display: 'Affichage',
    language: 'Langue',
    languageNames: { en: 'English', fr: 'Français' },
    theme: 'Thème',
    themes: { system: 'Système', light: 'Clair', dark: 'Sombre' },
    experimental: 'Expérimental',
    showLab: 'Afficher le Labo expérimental',
    macosBluetoothDirect: 'Expérimental : Bluetooth direct sur macOS',
    macosBluetoothDirectHint:
      'Le BalanceLab Link est la manière recommandée de se connecter sur macOS.',
  },
  bluetoothError: {
    link: 'BalanceLab Link',
    useLinkHint:
      "Le BalanceLab Link fonctionne sur tous les ordinateurs ; c'est la manière recommandée de se connecter.",
    openSettings: 'Ouvrir les réglages',
    enableSetting: {
      title: 'Le Bluetooth direct est désactivé',
      body: 'Activez « Expérimental : Bluetooth direct sur macOS » dans les réglages, puis réessayez.',
    },
    grantPermission: {
      title: "BalanceLab n'a pas accès au Bluetooth",
      body: 'Ouvrez Réglages Système → Confidentialité et sécurité → Bluetooth, autorisez BalanceLab, puis réessayez.',
    },
    turnBluetoothOn: {
      title: 'Le Bluetooth est désactivé',
      body: 'Activez le Bluetooth dans le Centre de contrôle ou dans Réglages Système → Bluetooth, puis réessayez.',
    },
    retryWithSync: {
      title: "La planche n'a pas répondu",
      body: 'Appuyez sur le bouton SYNC de la planche, puis réessayez tout de suite.',
    },
    reconnect: {
      title: 'La connexion a été perdue',
      body: 'BalanceLab essaie de se reconnecter. Vérifiez que la planche est allumée et à quelques mètres.',
    },
    useLink: {
      title: 'Le Bluetooth direct ne fonctionne pas ici',
      body: "Ce Mac n'a pas pu garder une connexion directe avec la planche.",
    },
  },
  quality: {
    label: 'Qualité',
    complete: 'Complet',
    interrupted: 'Interrompu',
    noisy: 'Bruité',
    'low-battery': 'Pile faible',
    clipped: 'Écrêté',
    overload: 'Surcharge',
  },
  error: {
    title: 'Un problème est survenu',
    body: "Cet écran s'est arrêté à cause d'une erreur inattendue. Vous pouvez copier le diagnostic ci-dessous et le joindre à un signalement de bug ; il ne contient aucune donnée personnelle.",
    diagnostics: 'Diagnostic',
    copy: 'Copier le diagnostic',
    copied: 'Copié.',
    copyFailed: 'La copie a échoué. Sélectionnez le texte et copiez-le à la main.',
    reload: 'Recharger',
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
