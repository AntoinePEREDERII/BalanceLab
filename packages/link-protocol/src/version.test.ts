import { describe, expect, it } from 'vitest';
import type { LinkMessage } from './messages.ts';
import { checkCompatibility, webFlasherUrl, WEB_FLASHER_URL } from './version.ts';

type HelloAck = Extract<LinkMessage, { type: 'HELLO_ACK' }>;
const ack = (protocolVersion: number, major: number, minor: number, patch: number): HelloAck => ({
  type: 'HELLO_ACK',
  protocolVersion,
  firmwareVersion: { major, minor, patch },
  linkAddress: '24:0a:c4:00:11:22',
  capabilities: 1,
});
const min = { major: 0, minor: 2, patch: 0 };

describe('checkCompatibility', () => {
  it('accepts the same protocol and a recent enough firmware', () => {
    expect(checkCompatibility(ack(1, 0, 2, 0), { minFirmware: min })).toEqual({ status: 'ok' });
    expect(checkCompatibility(ack(1, 1, 0, 0), { minFirmware: min }).status).toBe('ok');
  });

  it('sends the user to the flasher when the Link speaks an older protocol', () => {
    expect(checkCompatibility(ack(0, 9, 9, 9), { minFirmware: min }).status).toBe(
      'update-firmware',
    );
  });

  it('sends the user to the flasher when the firmware is older than the minimum', () => {
    expect(checkCompatibility(ack(1, 0, 1, 9), { minFirmware: min }).status).toBe(
      'update-firmware',
    );
    expect(
      checkCompatibility(ack(1, 0, 2, 0), { minFirmware: { major: 0, minor: 2, patch: 1 } }).status,
    ).toBe('update-firmware');
  });

  it('asks for a newer app when the Link speaks a newer protocol', () => {
    expect(checkCompatibility(ack(2, 0, 2, 0), { minFirmware: min }).status).toBe('update-app');
  });

  it('can be checked against another host protocol version', () => {
    expect(checkCompatibility(ack(2, 0, 2, 0), { minFirmware: min, hostProtocol: 2 }).status).toBe(
      'ok',
    );
  });
});

describe('web flasher link (issue #17)', () => {
  it('points at the flasher page of the GitHub Pages site', () => {
    expect(WEB_FLASHER_URL).toBe('https://antoineperederii.github.io/BalanceLab/flasher.html');
  });

  it('opens the page in the app language', () => {
    expect(webFlasherUrl('fr')).toBe(`${WEB_FLASHER_URL}?lang=fr`);
    expect(webFlasherUrl('en')).toBe(`${WEB_FLASHER_URL}?lang=en`);
  });
});
