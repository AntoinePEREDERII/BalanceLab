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
  pairing: {
    title: 'Pair the board over Bluetooth',
    intro: 'Pairing links the board to this computer. You usually do it once per computer.',
    prepare: [
      'Put batteries in the board and switch it on.',
      'Keep the board close to the computer.',
      'Only one board should be in SYNC mode: the first board found is the one paired.',
      'Press the SYNC button of the board, then start pairing right away.',
    ],
    start: 'Start pairing',
    cancel: 'Cancel',
    retry: 'Try again',
    useLink: 'Use the BalanceLab Link',
    progressLabel: 'Pairing progress',
    stage: {
      scan: 'Find the board',
      authenticate: 'Pair',
      enableHid: 'Enable the board as an input device',
      waitHid: 'Wait for the computer',
    },
    stageState: { done: 'done', current: 'in progress', pending: 'to do' },
    step: {
      scanning: 'Looking for the board (round {{round}})…',
      found: 'Board found.',
      removingStale: 'Removing the old pairing of the board…',
      authenticating: 'Pairing with the board (attempt {{attempt}})…',
      enablingHidService: 'Enabling the board as an input device…',
      waitingForHid: 'Waiting for the computer to finish…',
      paired: 'Paired.',
      starting: 'Starting…',
    },
    pairedTitle: 'The board is paired',
    pairedBody: 'You can now connect to it.',
    failedTitle: 'Pairing did not work',
    failure: {
      'no-adapter': 'No Bluetooth adapter is available on this computer.',
      'board-not-found': 'No board answered.',
      'authentication-failed': 'The board refused the pairing.',
      'hid-service-failed': 'The computer could not enable the board as an input device.',
      'hid-device-timeout':
        'The board paired, but the computer did not finish setting it up in time.',
      cancelled: 'Pairing was cancelled.',
      unexpected: 'Pairing stopped because of an unexpected error.',
    },
    adviceTitle: 'What you can do',
    advice: {
      'check-adapter':
        'Check that Bluetooth is on and that the computer has a working Bluetooth adapter.',
      'press-sync-and-retry':
        'Press the SYNC button of the board again, then try again right away.',
      'remove-board-in-settings':
        'Remove the board from the Bluetooth settings of the computer, then try again.',
      'not-a-balance-board':
        'The device that answered is a Wii Remote, not a balance board. Press SYNC on the board itself.',
      'use-link': 'Use the BalanceLab Link: it does not need pairing and works on every computer.',
    },
    diagnostics: 'Pairing diagnostics',
    diagnosticsHint: 'Attach this text to a bug report. It contains no personal data.',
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
  pairing: {
    title: 'Appairer la planche en Bluetooth',
    intro:
      "L'appairage relie la planche à cet ordinateur. On le fait en général une fois par ordinateur.",
    prepare: [
      'Mettez des piles dans la planche et allumez-la.',
      "Gardez la planche près de l'ordinateur.",
      'Une seule planche doit être en mode SYNC : la première trouvée est celle qui est appairée.',
      "Appuyez sur le bouton SYNC de la planche, puis lancez l'appairage tout de suite.",
    ],
    start: "Lancer l'appairage",
    cancel: 'Annuler',
    retry: 'Réessayer',
    useLink: 'Utiliser le BalanceLab Link',
    progressLabel: "Avancement de l'appairage",
    stage: {
      scan: 'Trouver la planche',
      authenticate: 'Appairer',
      enableHid: "Activer la planche comme périphérique d'entrée",
      waitHid: "Attendre l'ordinateur",
    },
    stageState: { done: 'fait', current: 'en cours', pending: 'à faire' },
    step: {
      scanning: 'Recherche de la planche (tour {{round}})…',
      found: 'Planche trouvée.',
      removingStale: "Suppression de l'ancien appairage de la planche…",
      authenticating: 'Appairage avec la planche (essai {{attempt}})…',
      enablingHidService: "Activation de la planche comme périphérique d'entrée…",
      waitingForHid: "L'ordinateur termine la configuration…",
      paired: 'Appairée.',
      starting: 'Démarrage…',
    },
    pairedTitle: 'La planche est appairée',
    pairedBody: 'Vous pouvez maintenant vous y connecter.',
    failedTitle: "L'appairage n'a pas fonctionné",
    failure: {
      'no-adapter': "Aucun adaptateur Bluetooth n'est disponible sur cet ordinateur.",
      'board-not-found': "Aucune planche n'a répondu.",
      'authentication-failed': "La planche a refusé l'appairage.",
      'hid-service-failed':
        "L'ordinateur n'a pas pu activer la planche comme périphérique d'entrée.",
      'hid-device-timeout':
        "La planche est appairée, mais l'ordinateur n'a pas fini de la configurer à temps.",
      cancelled: "L'appairage a été annulé.",
      unexpected: "L'appairage s'est arrêté à cause d'une erreur inattendue.",
    },
    adviceTitle: 'Que faire',
    advice: {
      'check-adapter':
        "Vérifiez que le Bluetooth est activé et que l'ordinateur a un adaptateur Bluetooth qui fonctionne.",
      'press-sync-and-retry':
        'Appuyez de nouveau sur le bouton SYNC de la planche, puis réessayez tout de suite.',
      'remove-board-in-settings':
        "Retirez la planche des réglages Bluetooth de l'ordinateur, puis réessayez.",
      'not-a-balance-board':
        "L'appareil qui a répondu est une Wii Remote, pas une planche d'équilibre. Appuyez sur SYNC sur la planche elle-même.",
      'use-link':
        "Utilisez le BalanceLab Link : il n'a pas besoin d'appairage et fonctionne sur tous les ordinateurs.",
    },
    diagnostics: "Diagnostic de l'appairage",
    diagnosticsHint:
      'Joignez ce texte à un signalement de bug. Il ne contient aucune donnée personnelle.',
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
