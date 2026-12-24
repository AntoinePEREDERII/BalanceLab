import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it } from 'vitest';
import { createI18n, type Language } from '../i18n/index.ts';
import {
  BLUETOOTH_REMEDIES,
  BluetoothErrorPanel,
  isBluetoothRemedy,
} from './BluetoothErrorPanel.tsx';

afterEach(cleanup);

function renderPanel(remedy: (typeof BLUETOOTH_REMEDIES)[number], language: Language = 'en') {
  render(
    <I18nextProvider i18n={createI18n(language)}>
      <BluetoothErrorPanel remedy={remedy} />
    </I18nextProvider>,
  );
}

describe('BluetoothErrorPanel', () => {
  it('knows the six remedies of BtError::remedy() (ADR-0005)', () => {
    expect([...BLUETOOTH_REMEDIES]).toEqual([
      'enableSetting',
      'grantPermission',
      'turnBluetoothOn',
      'retryWithSync',
      'reconnect',
      'useLink',
    ]);
    expect(isBluetoothRemedy('useLink')).toBe(true);
    expect(isBluetoothRemedy('UseLink')).toBe(false);
    expect(isBluetoothRemedy(undefined)).toBe(false);
  });

  it.each(BLUETOOTH_REMEDIES)('explains %s in English and French', (remedy) => {
    renderPanel(remedy, 'en');
    const en = screen.getByRole('alert').textContent;
    cleanup();
    renderPanel(remedy, 'fr');
    const fr = screen.getByRole('alert').textContent;
    for (const text of [en, fr]) {
      expect(text).not.toMatch(/bluetoothError\./);
      expect(text.length).toBeGreaterThan(40);
    }
    expect(fr).not.toBe(en);
  });

  it('links to Settings when the option is off', () => {
    renderPanel('enableSetting');
    expect(screen.getByRole('link', { name: 'Open Settings' }).getAttribute('href')).toBe(
      '#/settings',
    );
  });

  it('gives the macOS path to the Bluetooth permission', () => {
    renderPanel('grantPermission');
    expect(screen.getByRole('alert').textContent).toContain(
      'System Settings → Privacy & Security → Bluetooth',
    );
    cleanup();
    renderPanel('grantPermission', 'fr');
    expect(screen.getByRole('alert').textContent).toContain(
      'Réglages Système → Confidentialité et sécurité → Bluetooth',
    );
  });

  it('always points to the Link as the fallback', () => {
    for (const remedy of BLUETOOTH_REMEDIES) {
      renderPanel(remedy);
      expect(screen.getByRole('alert').textContent).toContain('BalanceLab Link');
      cleanup();
    }
  });
});
