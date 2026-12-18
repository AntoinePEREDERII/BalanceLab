import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App, MEDICAL_DISCLAIMER, TRADEMARK_NOTICE } from './index.ts';
import { loadSettings } from './settings.ts';

let storage: Storage;

beforeEach(() => {
  storage = window.localStorage;
  storage.clear();
});
afterEach(cleanup);

function acceptFirstRun() {
  fireEvent.click(screen.getByRole('button', { name: 'I understand' }));
}

describe('<App/>', () => {
  it('shows the medical disclaimer on first run, then the home screen', () => {
    render(<App storage={storage} />);
    expect(screen.getByTestId('medical-disclaimer').textContent).toBe(MEDICAL_DISCLAIMER.en);
    expect(screen.queryByRole('navigation')).toBeNull();

    acceptFirstRun();

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Home');
    expect(loadSettings(storage, 'en').firstRunAccepted).toBe(true);
  });

  it('skips the first-run screen once accepted', () => {
    storage.setItem(
      'balancelab.ui.settings.v1',
      JSON.stringify({ firstRunAccepted: true, language: 'en', showLab: false }),
    );
    render(<App storage={storage} />);
    expect(screen.getByRole('navigation')).toBeDefined();
  });

  it('lists the menu of spec §5 with Lab hidden by default', () => {
    render(<App storage={storage} />);
    acceptFirstRun();
    const entries = screen.getAllByRole('listitem').map((item) => item.textContent);
    expect(entries).toEqual([
      'Home',
      'Measure',
      'Health/Physio',
      'Games',
      'Controller',
      'Settings',
      'About',
    ]);
  });

  it('navigates to a placeholder screen', () => {
    render(<App storage={storage} />);
    acceptFirstRun();
    fireEvent.click(screen.getByRole('button', { name: 'Measure' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Measure');
    expect(screen.getByText('This screen is not built yet.')).toBeDefined();
  });

  it('shows both notices in About', () => {
    render(<App storage={storage} versionLabel="0.0.0 (test)" />);
    acceptFirstRun();
    fireEvent.click(screen.getByRole('button', { name: 'About' }));
    expect(screen.getByTestId('medical-disclaimer').textContent).toBe(MEDICAL_DISCLAIMER.en);
    expect(screen.getByTestId('trademark-notice').textContent).toBe(TRADEMARK_NOTICE.en);
    expect(screen.getByText('0.0.0 (test)')).toBeDefined();
  });

  it('switches to French and shows the French notices', () => {
    render(<App storage={storage} />);
    acceptFirstRun();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'fr' } });
    fireEvent.click(screen.getByRole('button', { name: 'À propos' }));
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
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Lab' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Lab');
  });
});
