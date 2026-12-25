import AxeBuilder from '@axe-core/playwright';
import { encodeMessage, PROTOCOL_VERSION } from '@balancelab/link-protocol';
import { expect, test, type Page } from '@playwright/test';
import { openWith, type StoredSettings } from './fixtures.ts';

/**
 * A fake Web Serial port in the page: it answers every HELLO with this
 * HELLO_ACK, as a Link with that firmware and protocol would (serial-protocol.md §5).
 * No real Link is involved: the bytes come from our own codec.
 */
async function openWithFakeLink(
  page: Page,
  settings: StoredSettings,
  ack: {
    protocolVersion: number;
    firmwareVersion: { major: number; minor: number; patch: number };
  },
) {
  const bytes = Array.from(
    encodeMessage({
      type: 'HELLO_ACK',
      ...ack,
      linkAddress: '02:00:00:00:00:a0',
      capabilities: 0,
    }),
  );
  await page.addInitScript((answer) => {
    let reply: ReadableStreamDefaultController<Uint8Array> | undefined;
    const port = {
      readable: null as ReadableStream<Uint8Array> | null,
      writable: null as WritableStream<Uint8Array> | null,
      open() {
        port.readable = new ReadableStream<Uint8Array>({
          start(controller) {
            reply = controller;
          },
        });
        port.writable = new WritableStream<Uint8Array>({
          write(chunk) {
            // The session sends 0x00 first, then HELLO frames.
            if (chunk.length > 1) reply?.enqueue(new Uint8Array(answer));
          },
        });
        return Promise.resolve();
      },
      close() {
        return Promise.resolve();
      },
    };
    Object.defineProperty(navigator, 'serial', {
      value: { requestPort: () => Promise.resolve(port) },
    });
  }, bytes);
  await openWith(page, settings, '#/connect');
}

test('an old Link firmware sends the person to the web flasher (#96)', async ({ page }) => {
  await openWithFakeLink(
    page,
    { firstRunAccepted: true, language: 'en' },
    { protocolVersion: PROTOCOL_VERSION, firmwareVersion: { major: 0, minor: 0, patch: 9 } },
  );
  await page.getByRole('button', { name: 'Connect: BalanceLab Link' }).click();
  const alert = page.getByRole('alert');
  await expect(alert.getByRole('heading')).toHaveText('The Link firmware is too old');
  const flasher = alert.getByRole('link', { name: 'Update the Link firmware' });
  await expect(flasher).toHaveAttribute(
    'href',
    'https://antoineperederii.github.io/BalanceLab/flasher.html?lang=en',
  );
  // The web demo opens it in a new tab.
  await expect(flasher).toHaveAttribute('target', '_blank');
  expect(await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).toMatchObject({
    violations: [],
  });
});

test('the flasher opens in the app language', async ({ page }) => {
  await openWithFakeLink(
    page,
    { firstRunAccepted: true, language: 'fr' },
    { protocolVersion: PROTOCOL_VERSION, firmwareVersion: { major: 0, minor: 0, patch: 9 } },
  );
  await page.getByRole('button', { name: 'Connecter: BalanceLab Link' }).click();
  await expect(
    page.getByRole('alert').getByRole('link', { name: 'Mettre à jour le firmware du Link' }),
  ).toHaveAttribute('href', 'https://antoineperederii.github.io/BalanceLab/flasher.html?lang=fr');
});

test('a Link newer than the app asks to update BalanceLab (#96)', async ({ page }) => {
  await openWithFakeLink(
    page,
    { firstRunAccepted: true, language: 'en' },
    { protocolVersion: PROTOCOL_VERSION + 1, firmwareVersion: { major: 9, minor: 0, patch: 0 } },
  );
  await page.getByRole('button', { name: 'Connect: BalanceLab Link' }).click();
  const alert = page.getByRole('alert');
  await expect(alert.getByRole('heading')).toHaveText('BalanceLab needs an update');
  await expect(alert.getByRole('link', { name: 'Update the Link firmware' })).toHaveCount(0);
  await expect(alert.getByRole('link', { name: 'Download the latest BalanceLab' })).toHaveAttribute(
    'href',
    'https://github.com/AntoinePEREDERII/BalanceLab/releases',
  );
});
