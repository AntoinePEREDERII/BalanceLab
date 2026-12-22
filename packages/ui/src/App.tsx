import { useMemo, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { createI18n, detectLanguage, LANGUAGES, type Language } from './i18n/index.ts';
import { visibleScreens, type Screen } from './screens.ts';
import { loadSettings, saveSettings, type UiSettings } from './settings.ts';

export interface AppProps {
  /** Where UI preferences persist. Defaults to `window.localStorage`. */
  storage?: Storage;
  /** Shown in About, for example "0.0.0 (web)". */
  versionLabel?: string;
}

export function App({ storage = window.localStorage, versionLabel = '' }: AppProps) {
  const [settings, setSettings] = useState<UiSettings>(() =>
    loadSettings(storage, detectLanguage(navigator.language)),
  );
  const i18n = useMemo(() => createI18n(settings.language), [settings.language]);

  const update = (patch: Partial<UiSettings>) => {
    setSettings((previous) => {
      const next = { ...previous, ...patch };
      saveSettings(storage, next);
      return next;
    });
  };

  return (
    <I18nextProvider i18n={i18n}>
      {settings.firstRunAccepted ? (
        <Shell settings={settings} update={update} versionLabel={versionLabel} />
      ) : (
        <FirstRun
          onAccept={() => {
            update({ firstRunAccepted: true });
          }}
        />
      )}
    </I18nextProvider>
  );
}

function FirstRun({ onAccept }: { onAccept: () => void }) {
  const { t } = useTranslation();
  return (
    <main className="bl-first-run" aria-labelledby="first-run-title">
      <h1 id="first-run-title">{t('firstRun.title')}</h1>
      <p className="bl-disclaimer" data-testid="medical-disclaimer">
        {t('firstRun.disclaimer')}
      </p>
      <button type="button" onClick={onAccept}>
        {t('firstRun.accept')}
      </button>
    </main>
  );
}

interface ShellProps {
  settings: UiSettings;
  update: (patch: Partial<UiSettings>) => void;
  versionLabel: string;
}

function Shell({ settings, update, versionLabel }: ShellProps) {
  const { t } = useTranslation();
  const [screen, setScreen] = useState<Screen>('home');
  const screens = visibleScreens(settings.showLab);
  const current = screens.includes(screen) ? screen : 'home';

  return (
    <div className="bl-shell">
      <nav aria-label={t('nav.label')}>
        <strong className="bl-brand">{t('appName')}</strong>
        <ul>
          {screens.map((entry) => (
            <li key={entry}>
              <button
                type="button"
                aria-current={entry === current ? 'page' : undefined}
                onClick={() => {
                  setScreen(entry);
                }}
              >
                {t(`nav.${entry}`)}
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <main aria-labelledby="screen-title">
        <h1 id="screen-title">{t(`nav.${current}`)}</h1>
        <ScreenBody
          screen={current}
          settings={settings}
          update={update}
          versionLabel={versionLabel}
        />
      </main>
    </div>
  );
}

function ScreenBody({ screen, settings, update, versionLabel }: ShellProps & { screen: Screen }) {
  const { t } = useTranslation();
  switch (screen) {
    case 'home':
      return <p>{t('home.intro')}</p>;
    case 'about':
      return (
        <>
          <p className="bl-disclaimer" data-testid="medical-disclaimer">
            {t('about.disclaimer')}
          </p>
          <p data-testid="trademark-notice">{t('about.trademark')}</p>
          <p>{t('about.license')}</p>
          {versionLabel === '' ? null : <p>{versionLabel}</p>}
        </>
      );
    case 'settings':
      return (
        <form
          onSubmit={(event) => {
            event.preventDefault();
          }}
        >
          <label>
            {t('settings.language')}{' '}
            <select
              value={settings.language}
              onChange={(event) => {
                update({ language: event.target.value as Language });
              }}
            >
              {LANGUAGES.map((language) => (
                <option key={language} value={language}>
                  {language === 'fr' ? 'Français' : 'English'}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={settings.showLab}
              onChange={(event) => {
                update({ showLab: event.target.checked });
              }}
            />{' '}
            {t('settings.showLab')}
          </label>
        </form>
      );
    default:
      return <p>{t('placeholder')}</p>;
  }
}
