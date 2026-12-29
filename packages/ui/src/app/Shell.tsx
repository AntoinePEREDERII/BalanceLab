import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../lib/cn.ts';
import { visibleScreens, type Screen } from '../screens.ts';
import { BrandMark } from './BrandMark.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { SCREEN_ICONS } from './icons.ts';
import { usePlatform } from './platformContext.ts';
import { hrefFor, screenFromHash, useHash } from './router.ts';
import { ConnectionScreen } from '../connection/ConnectionScreen.tsx';
import { DiagnosticsScreen } from '../diagnostics/DiagnosticsScreen.tsx';
import { MeasureScreen } from '../measure/MeasureScreen.tsx';
import { AboutScreen } from './screens/AboutScreen.tsx';
import { HomeScreen } from './screens/HomeScreen.tsx';
import { SettingsScreen } from './screens/SettingsScreen.tsx';
import { useSettings } from './settingsContext.ts';

export function Shell({ versionLabel }: { versionLabel: string }) {
  const { t } = useTranslation();
  const showLab = useSettings((s) => s.showLab);
  const showDiagnostics = useSettings((s) => s.showDiagnostics);
  const language = useSettings((s) => s.language);
  const theme = useSettings((s) => s.theme);
  const platform = usePlatform();
  const current = screenFromHash(useHash(), showLab, showDiagnostics);

  return (
    <div className="min-h-screen bg-bg text-fg md:flex">
      <a
        href="#main"
        onClick={(event) => {
          // Keep the hash route: move focus without changing the URL.
          event.preventDefault();
          document.getElementById('main')?.focus();
        }}
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-10 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2"
      >
        {t('skipToContent')}
      </a>
      <nav
        aria-label={t('nav.label')}
        className="border-b border-border bg-surface md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0 md:border-r md:border-b-0"
      >
        <div className="flex items-center gap-2 px-4 py-4 text-primary">
          <BrandMark className="size-8" />
          <span className="text-lg font-bold text-fg">{t('appName')}</span>
        </div>
        <ul className="flex gap-1 overflow-x-auto px-2 pb-2 md:flex-col md:overflow-visible">
          {visibleScreens(showLab, showDiagnostics).map((screen) => (
            <NavItem key={screen} screen={screen} current={screen === current} />
          ))}
        </ul>
      </nav>
      <div className="flex min-w-0 flex-1 flex-col">
        <main
          id="main"
          tabIndex={-1}
          aria-labelledby="screen-title"
          className="flex-1 px-4 py-6 outline-none md:px-10 md:py-8"
        >
          <h1 id="screen-title" className="mb-6 text-2xl font-bold text-fg md:text-3xl">
            {t(`nav.${current}`)}
          </h1>
          <ErrorBoundary key={current} context={{ versionLabel, language, theme, screen: current }}>
            <ScreenBody screen={current} versionLabel={versionLabel} />
          </ErrorBoundary>
        </main>
        {/* The web demo is a public surface: both notices stay visible. About already shows them. */}
        {platform === 'web' && current !== 'about' ? (
          <footer className="grid gap-1 border-t border-border px-4 py-4 text-sm text-fg-muted md:px-10">
            <p>{t('about.disclaimer')}</p>
            <p>{t('about.trademark')}</p>
          </footer>
        ) : null}
      </div>
    </div>
  );
}

function NavItem({ screen, current }: { screen: Screen; current: boolean }): ReactNode {
  const { t } = useTranslation();
  const Icon = SCREEN_ICONS[screen];
  return (
    <li className="shrink-0">
      <a
        href={hrefFor(screen)}
        aria-current={current ? 'page' : undefined}
        className={cn(
          'flex min-h-11 items-center gap-3 rounded-md px-3 whitespace-nowrap text-fg motion-safe:transition-colors',
          'hover:bg-surface-muted',
          current && 'bg-info-bg font-semibold text-info',
        )}
      >
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        {t(`nav.${screen}`)}
      </a>
    </li>
  );
}

function ScreenBody({ screen, versionLabel }: { screen: Screen; versionLabel: string }) {
  const { t } = useTranslation();
  switch (screen) {
    case 'home':
      return <HomeScreen />;
    case 'connect':
      return <ConnectionScreen />;
    case 'measure':
      return <MeasureScreen />;
    case 'diagnostics':
      return <DiagnosticsScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'about':
      return <AboutScreen versionLabel={versionLabel} />;
    default:
      return <p className="text-fg-muted">{t('placeholder')}</p>;
  }
}
