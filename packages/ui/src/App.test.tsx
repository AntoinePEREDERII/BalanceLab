import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App, MEDICAL_DISCLAIMER, standardPaths, TRADEMARK_NOTICE } from './index.ts';
import { loadSettings } from './settings.ts';

let storage: Storage;

beforeEach(() => {
  storage = window.localStorage;
  storage.clear();
  window.location.hash = '';
});
afterEach(() => {
  cleanup();
  delete document.documentElement.dataset['theme'];
});

function acceptFirstRun() {
  fireEvent.click(screen.getByRole('button', { name: 'I understand' }));
}

/** Follows a menu link the way a browser does: the hash changes, then hashchange fires. */
function go(name: string) {
  const link = within(screen.getByRole('navigation')).getByRole('link', { name });
  act(() => {
    window.location.hash = link.getAttribute('href') ?? '';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

function heading() {
  return screen.getByRole('heading', { level: 1 }).textContent;
}

describe('<App/>', () => {
  it('shows the medical disclaimer on first run, then the home screen', () => {
    render(<App storage={storage} />);
    expect(screen.getByTestId('medical-disclaimer').textContent).toBe(MEDICAL_DISCLAIMER.en);
    expect(screen.queryByRole('navigation')).toBeNull();

    acceptFirstRun();

    expect(heading()).toBe('Home');
    expect(loadSettings(storage, 'en').firstRunAccepted).toBe(true);
  });

  it('keeps both notices visible on every screen of the web demo', () => {
    render(<App storage={storage} />);
    expect(screen.getByTestId('trademark-notice').textContent).toBe(TRADEMARK_NOTICE.en);
    acceptFirstRun();
    for (const name of ['Home', 'Measure', 'Settings', 'About']) {
      go(name);
      expect(screen.getAllByText(MEDICAL_DISCLAIMER.en), name).toHaveLength(1);
      expect(screen.getAllByText(TRADEMARK_NOTICE.en), name).toHaveLength(1);
    }
  });

  it('has no notice footer in the desktop app', () => {
    render(<App storage={storage} platform="windows" />);
    expect(screen.queryByTestId('trademark-notice')).toBeNull();
    acceptFirstRun();
    expect(screen.queryByRole('contentinfo')).toBeNull();
  });

  describe('on the simulator from the start (#16)', () => {
    const paths = standardPaths({
      link: { available: false, reason: 'browser-unsupported' },
      bluetooth: { available: false, reason: 'desktop-only' },
    });
    const status = () =>
      within(screen.getByRole('region', { name: 'Board status' })).getByRole('status').textContent;

    it('connects once the disclaimer is accepted, and not again after a disconnection', async () => {
      const simulator = paths.find((path) => path.id === 'simulator');
      if (simulator === undefined) throw new Error('no simulator path');
      const createTransport = vi.spyOn(simulator, 'createTransport');
      render(<App storage={storage} connectionPaths={paths} startOn="simulator" />);
      expect(createTransport).not.toHaveBeenCalled();
      acceptFirstRun();
      go('Connection');
      await waitFor(() => {
        expect(status()).toBe('Connected');
      });
      fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }));
      await waitFor(() => {
        expect(status()).toBe('Not connected');
      });
      go('Home');
      go('Connection');
      expect(status()).toBe('Not connected');
      expect(createTransport).toHaveBeenCalledTimes(1);
    });

    it('stays disconnected when the shell does not ask for it', () => {
      render(<App storage={storage} connectionPaths={paths} />);
      acceptFirstRun();
      go('Connection');
      expect(status()).toBe('Not connected');
    });
  });

  it('skips the first-run screen once accepted', () => {
    storage.setItem(
      'balancelab.ui.settings.v1',
      JSON.stringify({ firstRunAccepted: true, language: 'en', showLab: false }),
    );
    render(<App storage={storage} />);
    expect(screen.getByRole('navigation')).toBeDefined();
  });

  it('lists the menu of spec §5, plus Connection, with Lab hidden by default', () => {
    render(<App storage={storage} />);
    acceptFirstRun();
    const entries = within(screen.getByRole('navigation'))
      .getAllByRole('listitem')
      .map((item) => item.textContent);
    expect(entries).toEqual([
      'Home',
      'Connection',
      'Measure',
      'Health/Physio',
      'Games',
      'Controller',
      'Settings',
      'About',
    ]);
  });

  it('navigates to a placeholder screen and marks the current entry', () => {
    render(<App storage={storage} />);
    acceptFirstRun();
    go('Games');
    expect(heading()).toBe('Games');
    expect(screen.getByText('This screen is not built yet.')).toBeDefined();
    const current = within(screen.getByRole('navigation')).getByRole('link', { current: 'page' });
    expect(current.textContent).toBe('Games');
  });

  it('opens the screen named in the URL hash', () => {
    window.location.hash = '#/settings';
    storage.setItem('balancelab.ui.settings.v1', JSON.stringify({ firstRunAccepted: true }));
    render(<App storage={storage} />);
    expect(heading()).toBe('Settings');
  });

  it('links each module card on Home to its screen', () => {
    render(<App storage={storage} />);
    acceptFirstRun();
    const link = screen.getByRole('link', { name: 'Open: Games' });
    expect(link.getAttribute('href')).toBe('#/games');
  });

  it('shows both notices in About', () => {
    render(<App storage={storage} versionLabel="0.0.0 (test)" />);
    acceptFirstRun();
    go('About');
    expect(screen.getByTestId('medical-disclaimer').textContent).toBe(MEDICAL_DISCLAIMER.en);
    expect(screen.getByTestId('trademark-notice').textContent).toBe(TRADEMARK_NOTICE.en);
    expect(screen.getByText('0.0.0 (test)')).toBeDefined();
  });

  it('switches to French, shows the French notices and sets the page language', () => {
    render(<App storage={storage} />);
    acceptFirstRun();
    go('Settings');
    fireEvent.click(screen.getByRole('radio', { name: 'Français' }));
    expect(document.documentElement.lang).toBe('fr');
    go('À propos');
    expect(screen.getByTestId('medical-disclaimer').textContent).toBe(MEDICAL_DISCLAIMER.fr);
    expect(screen.getByTestId('trademark-notice').textContent).toBe(TRADEMARK_NOTICE.fr);
  });

  it('shows the first-run screen in French for a French browser setting', () => {
    storage.setItem('balancelab.ui.settings.v1', JSON.stringify({ language: 'fr' }));
    render(<App storage={storage} />);
    expect(screen.getByTestId('medical-disclaimer').textContent).toBe(MEDICAL_DISCLAIMER.fr);
    expect(screen.getByRole('button', { name: "J'ai compris" })).toBeDefined();
  });

  it('shows Lab once enabled in Settings', () => {
    render(<App storage={storage} />);
    acceptFirstRun();
    go('Settings');
    fireEvent.click(screen.getByRole('switch', { name: 'Show the experimental Lab' }));
    go('Lab');
    expect(heading()).toBe('Lab');
  });

  it('applies and persists the chosen theme', () => {
    render(<App storage={storage} />);
    acceptFirstRun();
    expect(document.documentElement.dataset['theme']).toBe('light');
    go('Settings');
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(loadSettings(storage, 'en').theme).toBe('dark');
  });

  it('offers a skip link to the main content', () => {
    render(<App storage={storage} />);
    acceptFirstRun();
    fireEvent.click(screen.getByRole('link', { name: 'Skip to content' }));
    expect(document.activeElement?.id).toBe('main');
  });

  it('hides the macOS Bluetooth option outside the macOS desktop app', () => {
    window.location.hash = '#/settings';
    storage.setItem('balancelab.ui.settings.v1', JSON.stringify({ firstRunAccepted: true }));
    render(<App storage={storage} />);
    expect(screen.queryByRole('switch', { name: /Bluetooth direct/ })).toBeNull();
  });

  it('offers the macOS Bluetooth option on a Mac, off on first run, and stores it', () => {
    render(<App storage={storage} platform="macos" />);
    acceptFirstRun();
    go('Settings');
    const toggle = screen.getByRole<HTMLInputElement>('switch', {
      name: 'Experimental: Bluetooth direct on macOS',
    });
    expect(toggle.checked).toBe(false);
    expect(
      screen.getByText('The BalanceLab Link is the recommended way to connect on macOS.'),
    ).toBeDefined();
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(true);
    expect(loadSettings(storage, 'en').macosBluetoothDirect).toBe(true);
  });
});
