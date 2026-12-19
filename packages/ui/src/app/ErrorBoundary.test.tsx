import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../i18n/index.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';

function Crash(): never {
  throw new Error('kaboom');
}

const context = { versionLabel: '0.0.0 (test)', language: 'en', theme: 'light', screen: 'measure' };

beforeEach(() => {
  // React logs caught errors; keep the test output readable.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderCrash() {
  render(
    <I18nextProvider i18n={createI18n('en')}>
      <ErrorBoundary context={context}>
        <Crash />
      </ErrorBoundary>
    </I18nextProvider>,
  );
}

describe('ErrorBoundary', () => {
  it('shows a friendly screen with the diagnostics before any copy', () => {
    renderCrash();
    expect(screen.getByRole('alert')).toBeDefined();
    expect(screen.getByRole('heading', { name: 'Something went wrong' })).toBeDefined();
    const text = screen.getByTestId('diagnostics').textContent;
    expect(text).toContain('Error: Error: kaboom');
    expect(text).toContain('Screen: measure');
    expect(text).toContain('Version: 0.0.0 (test)');
  });

  it('copies exactly the text it shows', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderCrash();
    // eslint-disable-next-line @typescript-eslint/require-await
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy diagnostics' }));
    });
    expect(writeText).toHaveBeenCalledWith(screen.getByTestId('diagnostics').textContent);
    expect(screen.getByRole('status').textContent).toBe('Copied.');
  });

  it('says so when the copy fails', async () => {
    const writeText = vi.fn(() => Promise.reject(new Error('denied')));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderCrash();
    // eslint-disable-next-line @typescript-eslint/require-await
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy diagnostics' }));
    });
    expect(screen.getByRole('status').textContent).toBe(
      'Copy failed. Select the text and copy it by hand.',
    );
  });
});
