/** Texts of the web flasher page (issue #17), in English and French. */
export type FlasherLanguage = 'en' | 'fr';

export interface FlasherTexts {
  title: string;
  intro: string;
  needsTitle: string;
  needs: string[];
  driversTitle: string;
  drivers: string;
  stepsTitle: string;
  steps: string[];
  install: string;
  unsupported: string;
  notAllowed: string;
  firmware: (version: string) => string;
  commit: string;
  sha256: string;
  noFirmware: string;
  afterTitle: string;
  after: string;
  guide: string;
  backToDemo: string;
  otherLanguage: string;
}

export const FLASHER_TEXTS: Readonly<Record<FlasherLanguage, FlasherTexts>> = {
  en: {
    title: 'Install the BalanceLab Link firmware',
    intro:
      'The BalanceLab Link is an ESP32 board that bridges the balance board (Bluetooth Classic) to your computer over USB. This page writes its firmware from the browser.',
    needsTitle: 'You need',
    needs: [
      'An original ESP32 board: ESP32-WROOM-32, ESP32-WROVER or ESP32-D0WD. The ESP32-S2, S3, C3, C6 and H2 and the ESP8266 do not work, because they have no Bluetooth Classic. The installer refuses them.',
      'A USB cable that carries data. Many phone charging cables carry power only.',
      'Google Chrome or Microsoft Edge on a computer (Web Serial).',
    ],
    driversTitle: 'USB driver',
    drivers:
      'Most boards use a CP210x or CH340 USB-to-serial chip. Windows and macOS usually have the driver. If no port appears, install it: CP210x from Silicon Labs, CH340 from WCH, the chip makers.',
    stepsTitle: 'Steps',
    steps: [
      'Plug the ESP32 board into the computer.',
      'Click Install, choose the board’s serial port, and confirm.',
      'Wait until the installer says it is done. If it stays on "Connecting", hold the board’s BOOT (or IO0) button until writing starts.',
    ],
    install: 'Install',
    unsupported:
      'This browser cannot write to a USB serial port. Open this page in Google Chrome or Microsoft Edge on a computer.',
    notAllowed: 'The installer works only on an HTTPS page or on localhost.',
    firmware: (version) => `Firmware ${version}`,
    commit: 'commit',
    sha256: 'SHA-256',
    noFirmware:
      'No firmware is published with this build of the page. The GitHub Pages site carries it.',
    afterTitle: 'Afterwards',
    after:
      'Unplug the board and plug it in again. BalanceLab then finds the Link on its serial port, and the status LED lights while the app talks to it.',
    guide: 'Full guide: flashing and pairing',
    backToDemo: 'Back to the web demo',
    otherLanguage: 'Français',
  },
  fr: {
    title: 'Installer le firmware du BalanceLab Link',
    intro:
      'Le BalanceLab Link est une carte ESP32 qui relie la planche (Bluetooth Classic) à votre ordinateur en USB. Cette page écrit son firmware depuis le navigateur.',
    needsTitle: 'Il vous faut',
    needs: [
      'Une carte ESP32 d’origine : ESP32-WROOM-32, ESP32-WROVER ou ESP32-D0WD. Les ESP32-S2, S3, C3, C6 et H2 et l’ESP8266 ne conviennent pas, car ils n’ont pas le Bluetooth Classic. L’installateur les refuse.',
      'Un câble USB qui transmet les données. Beaucoup de câbles de charge de téléphone ne transmettent que le courant.',
      'Google Chrome ou Microsoft Edge sur un ordinateur (Web Serial).',
    ],
    driversTitle: 'Pilote USB',
    drivers:
      'La plupart des cartes utilisent une puce USB-série CP210x ou CH340. Windows et macOS ont en général le pilote. Si aucun port n’apparaît, installez-le : CP210x chez Silicon Labs, CH340 chez WCH, les fabricants des puces.',
    stepsTitle: 'Étapes',
    steps: [
      'Branchez la carte ESP32 sur l’ordinateur.',
      'Cliquez sur Installer, choisissez le port série de la carte, puis confirmez.',
      'Attendez que l’installateur indique qu’il a terminé. S’il reste sur « Connecting », maintenez le bouton BOOT (ou IO0) de la carte jusqu’au début de l’écriture.',
    ],
    install: 'Installer',
    unsupported:
      'Ce navigateur ne peut pas écrire sur un port série USB. Ouvrez cette page dans Google Chrome ou Microsoft Edge sur un ordinateur.',
    notAllowed: 'L’installateur ne fonctionne que sur une page HTTPS ou sur localhost.',
    firmware: (version) => `Firmware ${version}`,
    commit: 'commit',
    sha256: 'SHA-256',
    noFirmware:
      'Aucun firmware n’est publié avec cette version de la page. Le site GitHub Pages le contient.',
    afterTitle: 'Ensuite',
    after:
      'Débranchez la carte puis rebranchez-la. BalanceLab trouve alors le Link sur son port série, et la LED d’état s’allume tant que l’application lui parle.',
    guide: 'Guide complet : flashage et appairage',
    backToDemo: 'Retour à la démo web',
    otherLanguage: 'English',
  },
};

/** `?lang=fr|en` wins; otherwise the browser's first language. */
export function pickLanguage(search: string, browserLanguages: readonly string[]): FlasherLanguage {
  const asked = new URLSearchParams(search).get('lang');
  if (asked === 'fr' || asked === 'en') return asked;
  return browserLanguages[0]?.toLowerCase().startsWith('fr') === true ? 'fr' : 'en';
}
