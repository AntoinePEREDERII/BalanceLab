/**
 * Web flasher page for the BalanceLab Link (spec §7.2, issue #17).
 *
 * ESP Web Tools is bundled from npm: the page loads nothing from a CDN. The firmware
 * and its manifest sit next to this page under firmware/ (tools/firmware/flasher-bundle.py,
 * run by the pages workflow), because the browser needs them on the same origin.
 */
import { MEDICAL_DISCLAIMER, TRADEMARK_NOTICE } from '@balancelab/ui';
import '@balancelab/ui/styles.css';
import type { InstallButton } from 'esp-web-tools/dist/install-button.js';
import 'esp-web-tools/dist/install-button.js';
import './flasher.css';
import { FLASHER_TEXTS, pickLanguage, type FlasherLanguage } from './texts.ts';

declare global {
  interface HTMLElementTagNameMap {
    'esp-web-install-button': InstallButton;
  }
}

/** Relative to the page, so it works under the GitHub Pages sub-path. */
export const MANIFEST_PATH = 'firmware/manifest.json';
const INFO_PATH = 'firmware/info.json';
const GUIDE_URL = 'https://github.com/AntoinePEREDERII/BalanceLab/blob/dev/docs/link/';

interface FirmwareInfo {
  version: string;
  commit: string | null;
  size: number;
  sha256: string;
}

function isFirmwareInfo(value: unknown): value is FirmwareInfo {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['version'] === 'string' &&
    (v['commit'] === null || typeof v['commit'] === 'string') &&
    typeof v['size'] === 'number' &&
    typeof v['sha256'] === 'string'
  );
}

async function loadInfo(): Promise<FirmwareInfo | null> {
  try {
    const response = await fetch(INFO_PATH, { cache: 'no-cache' });
    if (!response.ok) return null;
    const info: unknown = await response.json();
    return isFirmwareInfo(info) ? info : null;
  } catch {
    return null;
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function section(title: string, ...content: Node[]): HTMLElement {
  return el('section', {}, el('h2', {}, title), ...content);
}

function render(root: HTMLElement, language: FlasherLanguage, info: FirmwareInfo | null): void {
  const t = FLASHER_TEXTS[language];
  document.documentElement.lang = language;
  document.title = t.title;

  const other: FlasherLanguage = language === 'fr' ? 'en' : 'fr';
  const install = el('div', { class: 'flasher-install', 'data-testid': 'install' });
  if (info === null) {
    install.append(el('p', { class: 'flasher-note', role: 'status' }, t.noFirmware));
  } else {
    const button = el(
      'esp-web-install-button',
      { manifest: MANIFEST_PATH },
      el('button', { slot: 'activate', class: 'flasher-button', type: 'button' }, t.install),
      el('p', { slot: 'unsupported', class: 'flasher-note', role: 'status' }, t.unsupported),
      el('p', { slot: 'not-allowed', class: 'flasher-note', role: 'status' }, t.notAllowed),
    );
    const details = [
      `${t.commit} ${info.commit ?? '?'}`,
      `${String(Math.round(info.size / 1024))} KiB`,
    ].join(' · ');
    install.append(
      el(
        'p',
        { class: 'flasher-version', 'data-testid': 'firmware-version' },
        t.firmware(info.version),
      ),
      button,
      el('p', { class: 'flasher-meta' }, details),
      el('p', { class: 'flasher-meta flasher-hash' }, `${t.sha256} ${info.sha256}`),
    );
  }

  const guide = `${GUIDE_URL}${language === 'fr' ? 'flashing-and-pairing.fr.md' : 'flashing-and-pairing.md'}`;
  root.replaceChildren(
    el(
      'header',
      { class: 'flasher-header' },
      el('h1', {}, t.title),
      el('a', { href: `?lang=${other}`, hreflang: other, lang: other }, t.otherLanguage),
    ),
    el('p', {}, t.intro),
    install,
    section(t.needsTitle, el('ul', {}, ...t.needs.map((need) => el('li', {}, need)))),
    section(t.driversTitle, el('p', {}, t.drivers)),
    section(t.stepsTitle, el('ol', {}, ...t.steps.map((step) => el('li', {}, step)))),
    section(t.afterTitle, el('p', {}, t.after)),
    el(
      'p',
      { class: 'flasher-links' },
      el('a', { href: guide }, t.guide),
      ' · ',
      el('a', { href: './' }, t.backToDemo),
    ),
    el(
      'footer',
      { class: 'flasher-footer' },
      el('p', { 'data-testid': 'medical-disclaimer' }, MEDICAL_DISCLAIMER[language]),
      el('p', { 'data-testid': 'trademark-notice' }, TRADEMARK_NOTICE[language]),
    ),
  );
}

const root = document.getElementById('flasher');
if (root === null) throw new Error('BalanceLab: #flasher element missing from flasher.html');
const language = pickLanguage(window.location.search, navigator.languages);
document.documentElement.dataset['theme'] = window.matchMedia('(prefers-color-scheme: dark)')
  .matches
  ? 'dark'
  : 'light';
render(root, language, null);
void loadInfo().then((info) => {
  render(root, language, info);
});
