import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { BrandMark } from './app/BrandMark.tsx';
import { OpenExternalContext, type OpenExternal } from './app/externalLinks.ts';
import { ErrorBoundary } from './app/ErrorBoundary.tsx';
import { PlatformContext, usePlatform, type Platform } from './app/platformContext.ts';
import { SettingsContext, useSettings } from './app/settingsContext.ts';
import { Shell } from './app/Shell.tsx';
import { Button } from './components/Button.tsx';
import { createConnectionStore } from './connection/connection.ts';
import { ConnectionContext, useConnection } from './connection/connectionContext.ts';
import type { ConnectionPath, PathId } from './connection/paths.ts';
import { SimulatorContext } from './simulator/simulatorContext.ts';
import type { SimulatorController } from './simulator/simulatorController.ts';
import { createI18n, detectLanguage } from './i18n/index.ts';
import { downloadFile } from './recording/downloadFile.ts';
import { createRecordingStore, type SaveFile } from './recording/recording.ts';
import { RecordingContext } from './recording/recordingContext.ts';
import { createSettingsStore } from './settings.ts';
import { applyTheme, resolveTheme } from './theme/theme.ts';

export interface AppProps {
  /** Where UI preferences persist. Defaults to `window.localStorage`. */
  storage?: Storage;
  /** Shown in About and in diagnostics, for example "0.0.0 (web)". */
  versionLabel?: string;
  /** The desktop app passes its OS; the web build leaves the default. */
  platform?: Platform;
  /** The connection paths this shell can build (spec §7.1). The web build passes the simulator. */
  connectionPaths?: readonly ConnectionPath[];
  /** Connects this path once the disclaimer is accepted. The web demo passes the simulator (#16). */
  startOn?: PathId;
  /** Shows the simulator control panel: web demo and desktop dev mode only (#23). */
  simulator?: SimulatorController;
  /** Where recordings go: the desktop app passes its save dialog; the default is a download. */
  saveFile?: SaveFile;
  /** Opens a web page outside the app. The desktop app passes the system browser; the web build, nothing. */
  openExternal?: OpenExternal;
}

export function App({
  storage = window.localStorage,
  versionLabel = '',
  platform = 'web',
  connectionPaths = NO_PATHS,
  startOn,
  simulator,
  saveFile = downloadFile,
  openExternal,
}: AppProps) {
  const [store] = useState(() => createSettingsStore(storage, detectLanguage(navigator.language)));
  const [connection] = useState(() => ({
    store: createConnectionStore({ paths: connectionPaths }),
    paths: connectionPaths,
  }));
  const [recording] = useState(() =>
    createRecordingStore({
      connection: connection.store,
      saveFile,
      appVersion: versionLabel === '' ? 'unknown' : versionLabel,
    }),
  );
  useEffect(() => {
    // The browser asks before it closes a page that holds an unsaved recording.
    const warn = (event: BeforeUnloadEvent) => {
      const { status } = recording.getState();
      if (status !== 'idle' && status !== 'saved') event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [recording]);
  return (
    <PlatformContext value={platform}>
      <OpenExternalContext value={openExternal ?? null}>
        <SettingsContext value={store}>
          <ConnectionContext value={connection}>
            <RecordingContext value={recording}>
              <SimulatorContext value={simulator ?? null}>
                <Root versionLabel={versionLabel} startOn={startOn} />
              </SimulatorContext>
            </RecordingContext>
          </ConnectionContext>
        </SettingsContext>
      </OpenExternalContext>
    </PlatformContext>
  );
}

const NO_PATHS: readonly ConnectionPath[] = [];

const DARK_QUERY = '(prefers-color-scheme: dark)';

function subscribeToSystemTheme(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', onChange);
  return () => {
    query.removeEventListener('change', onChange);
  };
}

function systemPrefersDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches;
}

function Root({ versionLabel, startOn }: { versionLabel: string; startOn: PathId | undefined }) {
  const language = useSettings((s) => s.language);
  const theme = useSettings((s) => s.theme);
  const firstRunAccepted = useSettings((s) => s.firstRunAccepted);
  const connect = useConnection((s) => s.connect);
  const prefersDark = useSyncExternalStore(subscribeToSystemTheme, systemPrefersDark);
  const i18n = useMemo(() => createI18n(language), [language]);

  // Layout effects run before the first paint: no light flash, and no
  // colour transition from the light tokens to the dark ones.
  useLayoutEffect(() => {
    applyTheme(document.documentElement, resolveTheme(theme, prefersDark));
  }, [theme, prefersDark]);
  useLayoutEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  // Runs once per visit: a person who disconnects stays disconnected.
  useEffect(() => {
    if (firstRunAccepted && startOn !== undefined) void connect(startOn);
  }, [firstRunAccepted, startOn, connect]);

  return (
    <I18nextProvider i18n={i18n}>
      <ErrorBoundary context={{ versionLabel, language, theme, screen: 'app' }}>
        {firstRunAccepted ? <Shell versionLabel={versionLabel} /> : <FirstRun />}
      </ErrorBoundary>
    </I18nextProvider>
  );
}

function FirstRun() {
  const { t } = useTranslation();
  const update = useSettings((s) => s.update);
  const platform = usePlatform();
  return (
    <main
      className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 px-6 py-12"
      aria-labelledby="first-run-title"
    >
      <BrandMark className="size-14 text-primary" />
      <h1 id="first-run-title" className="text-3xl font-bold text-fg">
        {t('firstRun.title')}
      </h1>
      <p
        className="rounded-lg border border-border bg-surface p-5 text-lg font-semibold text-fg"
        data-testid="medical-disclaimer"
      >
        {t('firstRun.disclaimer')}
      </p>
      <Button
        className="self-start"
        onClick={() => {
          update({ firstRunAccepted: true });
        }}
      >
        {t('firstRun.accept')}
      </Button>
      {platform === 'web' ? (
        <p className="text-sm text-fg-muted" data-testid="trademark-notice">
          {t('about.trademark')}
        </p>
      ) : null}
    </main>
  );
}
