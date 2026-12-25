import { PROTOCOL_VERSION, type LinkMessage } from './messages.ts';

export interface FirmwareVersion {
  major: number;
  minor: number;
  patch: number;
}

export type Compatibility =
  | { status: 'ok' }
  /** Older protocol or older firmware than the app needs: open the web flasher. */
  | { status: 'update-firmware'; reason: string }
  /** The Link speaks a newer protocol than this app: update the app. */
  | { status: 'update-app'; reason: string };

function compare(a: FirmwareVersion, b: FirmwareVersion): number {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

const show = (v: FirmwareVersion) => `${String(v.major)}.${String(v.minor)}.${String(v.patch)}`;

/**
 * Decides what the app does after HELLO_ACK (docs/link/serial-protocol.md, "Versioning").
 * The protocol versions must be equal; the firmware must be at least `minFirmware`.
 */
export function checkCompatibility(
  ack: Extract<LinkMessage, { type: 'HELLO_ACK' }>,
  options: { minFirmware: FirmwareVersion; hostProtocol?: number },
): Compatibility {
  const host = options.hostProtocol ?? PROTOCOL_VERSION;
  if (ack.protocolVersion < host) {
    return {
      status: 'update-firmware',
      reason: `Link protocol ${String(ack.protocolVersion)}, app needs ${String(host)}`,
    };
  }
  if (ack.protocolVersion > host) {
    return {
      status: 'update-app',
      reason: `Link protocol ${String(ack.protocolVersion)}, app speaks ${String(host)}`,
    };
  }
  if (compare(ack.firmwareVersion, options.minFirmware) < 0) {
    return {
      status: 'update-firmware',
      reason: `firmware ${show(ack.firmwareVersion)} is older than ${show(options.minFirmware)}`,
    };
  }
  return { status: 'ok' };
}

/**
 * The web flasher page (issue #17), published with the web demo. The app opens it when
 * checkCompatibility() returns `update-firmware`.
 */
export const WEB_FLASHER_URL = 'https://antoineperederii.github.io/BalanceLab/flasher.html';

/** The flasher page in the app's language. */
export function webFlasherUrl(language: 'en' | 'fr'): string {
  return `${WEB_FLASHER_URL}?lang=${language}`;
}
