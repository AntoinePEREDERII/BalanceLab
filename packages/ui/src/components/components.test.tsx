import { QUALITY_FLAGS } from '@balancelab/signal';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createI18n } from '../i18n/index.ts';
import { Button } from './Button.tsx';
import { QualityBadge } from './QualityBadge.tsx';
import { SegmentedControl } from './SegmentedControl.tsx';
import { Switch } from './Switch.tsx';

afterEach(cleanup);

describe('Button', () => {
  it('is a plain button by default, so it never submits a form by accident', () => {
    render(<Button>Go</Button>);
    expect(screen.getByRole('button', { name: 'Go' }).getAttribute('type')).toBe('button');
  });

  it('lets a caller class override a variant class', () => {
    render(<Button className="px-8">Go</Button>);
    const classes = screen.getByRole('button').className.split(' ');
    expect(classes).toContain('px-8');
    expect(classes).not.toContain('px-4');
  });
});

describe('QualityBadge', () => {
  it.each(QUALITY_FLAGS)('writes the %s flag out in English and French', (flag) => {
    const { unmount } = render(
      <I18nextProvider i18n={createI18n('en')}>
        <QualityBadge flag={flag} />
      </I18nextProvider>,
    );
    const en = screen.getByText(/./, { selector: `[data-quality="${flag}"]` }).textContent;
    unmount();
    render(
      <I18nextProvider i18n={createI18n('fr')}>
        <QualityBadge flag={flag} />
      </I18nextProvider>,
    );
    const fr = screen.getByText(/./, { selector: `[data-quality="${flag}"]` }).textContent;
    expect(en).toMatch(/^Quality: \S/);
    expect(fr).toMatch(/^Qualité: \S/);
    expect(en).not.toContain('quality.');
    expect(fr).not.toContain('quality.');
  });
});

describe('Switch', () => {
  it('is a labelled switch that reports its new state', () => {
    const onChange = vi.fn();
    render(<Switch label="Lab" checked={false} onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Lab' }));
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('SegmentedControl', () => {
  it('is a named radio group with the current value checked', () => {
    const onChange = vi.fn();
    render(
      <SegmentedControl
        legend="Theme"
        value="light"
        options={[
          { value: 'light', label: 'Light' },
          { value: 'dark', label: 'Dark' },
        ]}
        onChange={onChange}
      />,
    );
    expect(screen.getByRole('group', { name: 'Theme' })).toBeDefined();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Light' }).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(onChange).toHaveBeenCalledWith('dark');
  });
});
