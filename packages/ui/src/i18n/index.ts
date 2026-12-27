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
    connect: 'Connection',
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
  connection: {
    intro:
      'Choose how BalanceLab reaches the board. The BalanceLab Link is the recommended path; the simulator works without a board.',
    pathsTitle: 'Connection paths',
    recommended: 'Recommended',
    path: {
      link: {
        name: 'BalanceLab Link',
        body: 'The USB dongle that bridges the board. Works the same on every computer.',
      },
      bluetooth: {
        name: 'Bluetooth direct',
        body: 'Connects to the board without extra hardware, once it is paired.',
      },
      simulator: {
        name: 'Simulator',
        body: 'A virtual board with simulated values, to try BalanceLab without a board.',
      },
      replay: { name: 'Replay', body: 'Plays back a .blrec recording.' },
    },
    unavailable: {
      'browser-unsupported': 'This browser cannot use it. Use Chrome or Edge, or the desktop app.',
      'desktop-only': 'Available in the desktop app.',
      'not-in-this-version': 'Not available in this version yet.',
      'setting-off': 'Turn it on in Settings first.',
    },
    connect: 'Connect',
    port: 'Serial port',
    noPort: 'No serial port found. Plug the Link in.',
    portListFailed: 'BalanceLab could not read the serial ports.',
    likelyLink: 'likely the Link',
    refreshPorts: 'Refresh the ports',
    disconnect: 'Disconnect',
    chooseFile: 'Recording (.blrec)',
    statusTitle: 'Board status',
    phase: {
      idle: 'Not connected',
      connecting: 'Connecting…',
      initialising: 'Reading the board…',
      streaming: 'Connected',
      reconnecting: 'Connection lost. Reconnecting…',
      blocked: 'Connected, measurements blocked',
      ended: 'Replay finished',
      failed: 'Not connected',
    },
    via: 'Path',
    adapter: 'Adapter',
    firmware: 'Link firmware',
    battery: 'Battery',
    batteryOk: 'OK',
    batteryLow: 'Low. Replace the batteries soon.',
    batteryUnknown: 'Not known yet',
    interrupted:
      'The connection was lost during this session. Recordings made meanwhile are marked interrupted.',
    simulated: 'Simulated data: no real board is connected.',
    problem: {
      'link-not-found': {
        title: 'BalanceLab Link not found',
        body: 'Plug the Link into a USB port, wait a few seconds, then try again. If it still does not appear, try another cable or port.',
      },
      'link-port-busy': {
        title: "The Link's port is in use",
        body: 'Another program holds this serial port, such as a serial monitor, the Arduino IDE or esptool. Close it, then try again.',
      },
      'link-firmware-outdated': {
        title: 'The Link firmware is too old',
        body: 'This version of BalanceLab needs a newer Link firmware. Update it with the web flasher, then connect again.',
      },
      'link-app-outdated': {
        title: 'BalanceLab needs an update',
        body: 'The Link runs a newer firmware than this version of BalanceLab understands. Install the latest BalanceLab, then connect again.',
      },
      'board-not-answering': {
        title: 'The board does not answer',
        body: 'Check that the board has batteries and is switched on. Press its SYNC button, then try again right away.',
      },
      'not-a-board': {
        title: 'This device is not a balance board',
        body: 'The device that answered is not a board compatible with the Wii Balance Board. Switch off other controllers nearby, then try again.',
      },
      'calibration-blocked': {
        title: 'Measurements are blocked',
        body: 'BalanceLab could not read a valid calibration from the board and has none saved for it, so weights would be wrong. Switch the board off and on, then try again.',
      },
      'recording-invalid': {
        title: 'This recording cannot be read',
        body: 'The file is not a valid .blrec recording. Choose another file.',
      },
      unknown: {
        title: 'Connection failed',
        body: 'Something unexpected stopped the connection. Try again, or use another path.',
      },
    },
    action: {
      retry: 'Try again',
      flasher: 'Update the Link firmware',
      appUpdate: 'Download the latest BalanceLab',
      useLink: 'Use the BalanceLab Link',
      useSimulator: 'Use the simulator',
    },
  },
  measure: {
    noBoardTitle: 'No board connected',
    noBoardBody: 'Connect a board, or the simulator, to see the live values.',
    blockedTitle: 'Measurements are blocked',
    blockedBody:
      'The board has no valid calibration, so its weights would be wrong. Open Connection to see what to do.',
    openConnection: 'Open Connection',
    total: 'Total weight',
    phase: { empty: 'Board empty', measuring: 'Measuring…', locked: 'Stable' },
    stableWeight: 'Stable weight: {{weight}}. Quality: {{quality}}.',
    unit: 'Unit',
    tare: 'Tare',
    clearTare: 'Clear tare',
    tareSet: 'Tare set: {{weight}}.',
    tareRefused: 'Tare not possible. It needs an empty board, still for one second.',
    simulated: 'Simulated data',
    cop: 'Centre of pressure',
    front: 'Front',
    copAt: 'Centre of pressure: x = {{x}} mm (+ to the right), y = {{y}} mm (+ to the front).',
    copNone: 'No centre of pressure: the load is too light.',
    sensors: 'Sensors',
    sensor: {
      frontLeft: 'Front left',
      frontRight: 'Front right',
      backLeft: 'Back left',
      backRight: 'Back right',
    },
    indicators: 'Indicators',
    connection: 'Connection',
    button: 'Front button',
    buttonDown: 'Pressed',
    buttonUp: 'Released',
    packetLoss: 'Packet loss',
    gaps: 'Gaps over 50 ms',
    limits:
      'Indicative values. The board is a research-grade sensor (about ±9 N, PRT-16) and samples irregularly (PRT-15).',
  },
  simulator: {
    title: 'Simulator controls',
    intro: 'Simulated data only. Changing the scenario or the seed restarts the virtual board.',
    scenario: 'Scenario',
    seed: 'Seed',
    restart: 'Restart with this seed',
    running: 'Running: {{scenario}}, seed {{seed}}.',
    pressButton: 'Press the front button',
    drop: 'Drop the connection',
    stepOn: 'Step on',
    stepOff: 'Step off',
    mass: 'Mass',
    sway: 'Sway (× eyes open)',
    copX: 'COP offset x (+ right)',
    copY: 'COP offset y (+ front)',
    noise: 'Sensor noise',
    counts_one: '{{count}} count',
    counts_other: '{{count}} counts',
    battery: 'Battery byte (PRT-20, research)',
    scenarios: {
      demo: 'Demo: still 74 kg load',
      'simple-weighing': 'Simple weighing: 70 kg, eyes open',
      'child-25kg': 'A 25 kg child, narrow stance',
      'heavy-140kg': 'A 140 kg person, near the rated load',
      romberg: 'Romberg: 30 s eyes open, then 30 s eyes closed',
      'post-op-70-30': 'Weight bearing 70 % right, 30 % left',
      'low-battery': 'Low battery',
      'disconnect-mid-test': 'Radio dropout of 3 s in a 30 s test',
      'sit-to-stand': 'Sit-to-stand',
      jump: 'Countermovement jump, 400 ms of flight',
    },
  },
  recording: {
    title: 'Recording',
    status: {
      idle: 'Not recording',
      recording: 'Recording',
      unsaved: 'Not saved yet',
      saving: 'Saving…',
      saved: 'Saved',
    },
    elapsed: 'Recording time',
    start: 'Record',
    stop: 'Stop',
    save: 'Save the recording',
    saveAgain: 'Save again',
    export: 'Export it now',
    discard: 'Discard',
    discardConfirm: 'Discard for good',
    interruptedBody:
      'The connection was lost during this recording. The file is marked as interrupted.',
    failed:
      'The recording could not be saved. It is still in memory: export it now, for example to another folder or drive, before you close BalanceLab.',
    fromStart: 'Record from the start of the connection',
    fromStartHint:
      'Also records how the board connects, which helps to find out why a connection fails. It applies to the next connection, not to a replay.',
    fromStartBlocked:
      'The next connection will not be recorded until this recording is saved or discarded.',
  },
  replay: {
    title: 'Replay',
    position: '{{position}} / {{duration}}',
    progress: 'Position in the recording',
    play: 'Play',
    pause: 'Pause',
    again: 'Play again',
    speed: 'Speed',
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
    connect: 'Connexion',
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
  connection: {
    intro:
      'Choisissez comment BalanceLab joint la planche. Le BalanceLab Link est la voie recommandée ; le simulateur fonctionne sans planche.',
    pathsTitle: 'Voies de connexion',
    recommended: 'Recommandé',
    path: {
      link: {
        name: 'BalanceLab Link',
        body: 'La clé USB qui fait le pont avec la planche. Fonctionne de la même façon sur tous les ordinateurs.',
      },
      bluetooth: {
        name: 'Bluetooth direct',
        body: 'Se connecte à la planche sans matériel en plus, une fois appairée.',
      },
      simulator: {
        name: 'Simulateur',
        body: 'Une planche virtuelle aux valeurs simulées, pour essayer BalanceLab sans planche.',
      },
      replay: { name: 'Relecture', body: 'Rejoue un enregistrement .blrec.' },
    },
    unavailable: {
      'browser-unsupported':
        "Ce navigateur ne peut pas l'utiliser. Utilisez Chrome ou Edge, ou l'application de bureau.",
      'desktop-only': "Disponible dans l'application de bureau.",
      'not-in-this-version': 'Pas encore disponible dans cette version.',
      'setting-off': "Activez-la d'abord dans les Réglages.",
    },
    connect: 'Connecter',
    port: 'Port série',
    noPort: 'Aucun port série trouvé. Branchez le Link.',
    portListFailed: "BalanceLab n'a pas pu lire les ports série.",
    likelyLink: 'probablement le Link',
    refreshPorts: 'Actualiser les ports',
    disconnect: 'Déconnecter',
    chooseFile: 'Enregistrement (.blrec)',
    statusTitle: 'État de la planche',
    phase: {
      idle: 'Non connectée',
      connecting: 'Connexion…',
      initialising: 'Lecture de la planche…',
      streaming: 'Connectée',
      reconnecting: 'Connexion perdue. Reconnexion…',
      blocked: 'Connectée, mesures bloquées',
      ended: 'Relecture terminée',
      failed: 'Non connectée',
    },
    via: 'Voie',
    adapter: 'Adaptateur',
    firmware: 'Firmware du Link',
    battery: 'Piles',
    batteryOk: 'OK',
    batteryLow: 'Faibles. Remplacez les piles bientôt.',
    batteryUnknown: 'Pas encore connu',
    interrupted:
      'La connexion a été perdue pendant cette session. Les enregistrements faits pendant ce temps sont marqués interrompus.',
    simulated: "Données simulées : aucune vraie planche n'est connectée.",
    problem: {
      'link-not-found': {
        title: 'BalanceLab Link introuvable',
        body: "Branchez le Link sur un port USB, attendez quelques secondes, puis réessayez. S'il n'apparaît toujours pas, essayez un autre câble ou un autre port.",
      },
      'link-port-busy': {
        title: 'Le port du Link est occupé',
        body: "Un autre programme utilise ce port série, par exemple un moniteur série, l'IDE Arduino ou esptool. Fermez-le, puis réessayez.",
      },
      'link-firmware-outdated': {
        title: 'Le firmware du Link est trop ancien',
        body: "Cette version de BalanceLab a besoin d'un firmware du Link plus récent. Mettez-le à jour avec le flasheur web, puis reconnectez-vous.",
      },
      'link-app-outdated': {
        title: 'BalanceLab doit être mis à jour',
        body: 'Le Link utilise un firmware plus récent que ce que cette version de BalanceLab comprend. Installez la dernière version de BalanceLab, puis reconnectez-vous.',
      },
      'board-not-answering': {
        title: 'La planche ne répond pas',
        body: "Vérifiez que la planche a des piles et qu'elle est allumée. Appuyez sur son bouton SYNC, puis réessayez tout de suite.",
      },
      'not-a-board': {
        title: "Cet appareil n'est pas une planche d'équilibre",
        body: "L'appareil qui a répondu n'est pas une planche compatible avec la Wii Balance Board. Éteignez les autres manettes à proximité, puis réessayez.",
      },
      'calibration-blocked': {
        title: 'Les mesures sont bloquées',
        body: "BalanceLab n'a pas pu lire un étalonnage valide sur la planche et n'en a aucun en mémoire pour elle : les poids seraient faux. Éteignez puis rallumez la planche, puis réessayez.",
      },
      'recording-invalid': {
        title: 'Cet enregistrement est illisible',
        body: "Le fichier n'est pas un enregistrement .blrec valide. Choisissez un autre fichier.",
      },
      unknown: {
        title: 'La connexion a échoué',
        body: 'Un problème inattendu a interrompu la connexion. Réessayez, ou utilisez une autre voie.',
      },
    },
    action: {
      retry: 'Réessayer',
      flasher: 'Mettre à jour le firmware du Link',
      appUpdate: 'Télécharger la dernière version de BalanceLab',
      useLink: 'Utiliser le BalanceLab Link',
      useSimulator: 'Utiliser le simulateur',
    },
  },
  measure: {
    noBoardTitle: 'Aucune planche connectée',
    noBoardBody: 'Connectez une planche, ou le simulateur, pour voir les valeurs en direct.',
    blockedTitle: 'Les mesures sont bloquées',
    blockedBody:
      "La planche n'a pas d'étalonnage valide : ses poids seraient faux. Ouvrez Connexion pour savoir quoi faire.",
    openConnection: 'Ouvrir Connexion',
    total: 'Poids total',
    phase: { empty: 'Planche vide', measuring: 'Mesure en cours…', locked: 'Stable' },
    stableWeight: 'Poids stable : {{weight}}. Qualité : {{quality}}.',
    unit: 'Unité',
    tare: 'Tare',
    clearTare: 'Effacer la tare',
    tareSet: 'Tare enregistrée : {{weight}}.',
    tareRefused: 'Tare impossible. Il faut une planche vide, immobile depuis une seconde.',
    simulated: 'Données simulées',
    cop: 'Centre de pression',
    front: 'Avant',
    copAt: "Centre de pression : x = {{x}} mm (+ vers la droite), y = {{y}} mm (+ vers l'avant).",
    copNone: 'Pas de centre de pression : la charge est trop légère.',
    sensors: 'Capteurs',
    sensor: {
      frontLeft: 'Avant gauche',
      frontRight: 'Avant droit',
      backLeft: 'Arrière gauche',
      backRight: 'Arrière droit',
    },
    indicators: 'Indicateurs',
    connection: 'Connexion',
    button: 'Bouton avant',
    buttonDown: 'Appuyé',
    buttonUp: 'Relâché',
    packetLoss: 'Paquets perdus',
    gaps: 'Trous de plus de 50 ms',
    limits:
      'Valeurs indicatives. La planche est un capteur de niveau recherche (environ ±9 N, PRT-16) et son échantillonnage est irrégulier (PRT-15).',
  },
  simulator: {
    title: 'Commandes du simulateur',
    intro:
      'Données simulées uniquement. Changer de scénario ou de graine redémarre la planche virtuelle.',
    scenario: 'Scénario',
    seed: 'Graine',
    restart: 'Redémarrer avec cette graine',
    running: 'En cours : {{scenario}}, graine {{seed}}.',
    pressButton: 'Appuyer sur le bouton avant',
    drop: 'Couper la connexion',
    stepOn: 'Monter sur la planche',
    stepOff: 'Descendre de la planche',
    mass: 'Masse',
    sway: 'Oscillation (× yeux ouverts)',
    copX: 'Décalage du CdP en x (+ droite)',
    copY: 'Décalage du CdP en y (+ avant)',
    noise: 'Bruit des capteurs',
    counts_one: '{{count}} point',
    counts_other: '{{count}} points',
    battery: "Octet des piles (PRT-20, à l'étude)",
    scenarios: {
      demo: 'Démo : charge immobile de 74 kg',
      'simple-weighing': 'Pesée simple : 70 kg, yeux ouverts',
      'child-25kg': 'Un enfant de 25 kg, pieds rapprochés',
      'heavy-140kg': 'Une personne de 140 kg, près de la charge nominale',
      romberg: 'Romberg : 30 s yeux ouverts, puis 30 s yeux fermés',
      'post-op-70-30': 'Appui 70 % à droite, 30 % à gauche',
      'low-battery': 'Piles faibles',
      'disconnect-mid-test': 'Coupure radio de 3 s pendant un test de 30 s',
      'sit-to-stand': 'Assis-debout',
      jump: 'Saut avec contre-mouvement, 400 ms de vol',
    },
  },
  recording: {
    title: 'Enregistrement',
    status: {
      idle: "Pas d'enregistrement en cours",
      recording: 'Enregistrement en cours',
      unsaved: 'Pas encore sauvegardé',
      saving: 'Sauvegarde…',
      saved: 'Sauvegardé',
    },
    elapsed: "Durée de l'enregistrement",
    start: 'Enregistrer',
    stop: 'Arrêter',
    save: "Sauvegarder l'enregistrement",
    saveAgain: 'Sauvegarder à nouveau',
    export: "L'exporter maintenant",
    discard: 'Supprimer',
    discardConfirm: 'Supprimer définitivement',
    interruptedBody:
      'La connexion a été perdue pendant cet enregistrement. Le fichier est marqué comme interrompu.',
    failed:
      "L'enregistrement n'a pas pu être sauvegardé. Il est encore en mémoire : exportez-le maintenant, par exemple vers un autre dossier ou disque, avant de fermer BalanceLab.",
    fromStart: 'Enregistrer dès le début de la connexion',
    fromStartHint:
      "Enregistre aussi la façon dont la planche se connecte, ce qui aide à comprendre pourquoi une connexion échoue. S'applique à la prochaine connexion, pas à une relecture.",
    fromStartBlocked:
      "La prochaine connexion ne sera pas enregistrée tant que cet enregistrement n'est pas sauvegardé ou supprimé.",
  },
  replay: {
    title: 'Relecture',
    position: '{{position}} / {{duration}}',
    progress: "Position dans l'enregistrement",
    play: 'Lire',
    pause: 'Pause',
    again: 'Relire',
    speed: 'Vitesse',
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
