/**
 * Connection screen (#21): the paths of spec §7.1, the board status, and a
 * clear next step for each connection problem of spec §11.
 */
import { webFlasherUrl } from '@balancelab/link-protocol';
import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { redactPaths } from '../app/diagnostics.ts';
import { useOpenExternal } from '../app/externalLinks.ts';
import { Badge, type BadgeProps } from '../components/Badge.tsx';
import { Button, buttonVariants } from '../components/Button.tsx';
import { Card } from '../components/Card.tsx';
import type { ConnectionPhase } from './connection.ts';
import { ConnectionRecording } from '../recording/ConnectionRecording.tsx';
import { useConnection, useConnectionPaths } from './connectionContext.ts';
import { sortPaths, type ConnectionPath, type PathChoice, type PathId } from './paths.ts';
import { errorText, type ConnectionProblem } from './problems.ts';

/** Where the installers of every release are (docs/setup/releasing.md). */
const RELEASES_URL = 'https://github.com/AntoinePEREDERII/BalanceLab/releases';

type Action = 'retry' | 'flasher' | 'appUpdate' | 'useLink' | 'useSimulator';

/** Actions that open a web page outside the app rather than reconnect. */
type LinkAction = Extract<Action, 'flasher' | 'appUpdate'>;

/** Spec §11: every problem gets at least one thing to do. */
const ACTIONS: Record<ConnectionProblem, Action[]> = {
  'link-not-found': ['retry', 'useSimulator'],
  'link-port-busy': ['retry', 'useSimulator'],
  'link-firmware-outdated': ['flasher', 'retry'],
  'link-app-outdated': ['appUpdate', 'useSimulator'],
  'board-not-answering': ['retry', 'useLink'],
  'not-a-board': ['retry', 'useLink'],
  'calibration-blocked': ['retry'],
  'recording-invalid': ['useSimulator'],
  unknown: ['retry', 'useSimulator'],
};

const PHASE_TONE: Record<ConnectionPhase, NonNullable<BadgeProps['tone']>> = {
  idle: 'neutral',
  connecting: 'info',
  initialising: 'info',
  streaming: 'success',
  reconnecting: 'warning',
  blocked: 'danger',
  ended: 'neutral',
  failed: 'neutral',
};

const BUSY: readonly ConnectionPhase[] = ['connecting', 'initialising'];

export function ConnectionScreen() {
  const { t } = useTranslation();
  const paths = sortPaths(useConnectionPaths());
  const [files, setFiles] = useState<Partial<Record<PathId, Blob>>>({});
  const [choices, setChoices] = useState<Partial<Record<PathId, string>>>({});
  const connect = useConnection((s) => s.connect);
  const busy = useConnection((s) => BUSY.includes(s.phase));

  const start = (id: PathId) => {
    const choice = choices[id];
    if (choice === undefined) void connect(id, files[id]);
    else void connect(id, files[id], choice);
  };

  return (
    <div className="grid max-w-4xl grid-cols-1 gap-6">
      <p className="text-lg text-fg-muted">{t('connection.intro')}</p>
      <BoardStatus />
      <Problem paths={paths} onConnect={start} />
      <ConnectionRecording />
      <section aria-labelledby="paths-title" className="grid grid-cols-1 gap-3">
        <h2 id="paths-title" className="text-lg font-semibold text-fg">
          {t('connection.pathsTitle')}
        </h2>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {paths.map((path) => (
            <li key={path.id} className="flex min-w-0">
              <PathCard
                path={path}
                busy={busy}
                file={files[path.id]}
                onFile={(file) => {
                  setFiles((old) => ({ ...old, [path.id]: file }));
                }}
                choice={choices[path.id]}
                onChoice={(choice) => {
                  setChoices((old) => ({ ...old, [path.id]: choice }));
                }}
                onConnect={() => {
                  start(path.id);
                }}
              />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function PathCard({
  path,
  busy,
  file,
  onFile,
  choice,
  onChoice,
  onConnect,
}: {
  path: ConnectionPath;
  busy: boolean;
  file: Blob | undefined;
  onFile: (file: Blob | undefined) => void;
  choice: string | undefined;
  onChoice: (choice: string | undefined) => void;
  onConnect: () => void;
}) {
  const { t } = useTranslation();
  const titleId = `path-${path.id}`;
  const name = t(`connection.path.${path.id}.name`);
  return (
    <Card aria-labelledby={titleId} className="flex min-w-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 id={titleId} className="font-semibold text-fg">
          {name}
        </h3>
        {path.id === 'link' ? <Badge tone="info">{t('connection.recommended')}</Badge> : null}
      </div>
      <p className="flex-1 text-fg-muted">{t(`connection.path.${path.id}.body`)}</p>
      {path.availability.available ? (
        <>
          {path.listChoices === undefined ? null : (
            <ChoicePicker
              list={path.listChoices}
              pathId={path.id}
              choice={choice}
              onChoice={onChoice}
            />
          )}
          {path.needsFile === true ? (
            <label className="grid gap-1 text-sm text-fg">
              {t('connection.chooseFile')}
              <input
                type="file"
                accept=".blrec,.gz,.jsonl,application/x-ndjson"
                className="w-full min-w-0 text-sm text-fg-muted file:mr-3 file:rounded-md file:border file:border-border file:bg-surface-muted file:px-3 file:py-1.5 file:text-fg"
                onChange={(event) => {
                  onFile(event.currentTarget.files?.[0]);
                }}
              />
            </label>
          ) : null}
          <Button
            className="self-start"
            variant={path.id === 'link' ? 'primary' : 'secondary'}
            disabled={busy || (path.needsFile === true && file === undefined)}
            aria-label={`${t('connection.connect')}: ${name}`}
            onClick={onConnect}
          >
            {t('connection.connect')}
          </Button>
        </>
      ) : (
        <p className="text-sm text-fg">{t(`connection.unavailable.${path.availability.reason}`)}</p>
      )}
    </Card>
  );
}

/** Recommended first, keeping the shell's order otherwise. */
function byRecommendation(list: PathChoice[]): PathChoice[] {
  return [...list].sort((a, b) => Number(b.recommended === true) - Number(a.recommended === true));
}

/** The serial ports of the Link (#117): a list, a refresh button, or a hint when there is none. */
function ChoicePicker({
  list,
  pathId,
  choice,
  onChoice,
}: {
  list: () => Promise<PathChoice[]>;
  pathId: PathId;
  choice: string | undefined;
  onChoice: (choice: string | undefined) => void;
}) {
  const { t } = useTranslation();
  const [options, setOptions] = useState<PathChoice[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      const found = byRecommendation(await list());
      setFailure(null);
      setOptions(found);
      onChoice(found[0]?.id);
    } catch (error) {
      // Not "no port": the list itself failed (permissions, native error).
      setFailure(redactPaths(errorText(error)));
      setOptions([]);
      onChoice(undefined);
    }
  }, [list, onChoice]);
  useEffect(() => {
    void refresh();
    // Once per card: a refresh afterwards is the person's choice.
  }, []);

  if (options === null) return null;
  const selectId = `choice-${pathId}`;
  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm text-fg">
      {failure !== null ? (
        <>
          <p>{t('connection.portListFailed')}</p>
          <p className="break-words text-fg-muted">{failure}</p>
        </>
      ) : options.length === 0 ? (
        <p>{t('connection.noPort')}</p>
      ) : (
        <>
          <label htmlFor={selectId} className="-mb-1">
            {t('connection.port')}
          </label>
          <select
            id={selectId}
            value={choice ?? ''}
            className="w-full min-w-0 truncate rounded-md border border-border bg-surface px-2 py-1.5 text-fg"
            onChange={(event) => {
              onChoice(event.currentTarget.value);
            }}
          >
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.recommended === true ? `${o.label} · ${t('connection.likelyLink')}` : o.label}
              </option>
            ))}
          </select>
        </>
      )}
      <Button
        className="self-start"
        variant="secondary"
        onClick={() => {
          void refresh();
        }}
      >
        {t('connection.refreshPorts')}
      </Button>
    </div>
  );
}

function BoardStatus() {
  const { t } = useTranslation();
  const pathId = useConnection((s) => s.pathId);
  const phase = useConnection((s) => s.phase);
  const info = useConnection((s) => s.info);
  const lowBattery = useConnection((s) => s.lowBattery);
  const interrupted = useConnection((s) => s.interrupted);
  const disconnect = useConnection((s) => s.disconnect);
  const active = phase !== 'idle' && phase !== 'failed';

  return (
    <Card aria-labelledby="board-status-title" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="board-status-title" className="text-lg font-semibold text-fg">
          {t('connection.statusTitle')}
        </h2>
        <Badge tone={PHASE_TONE[phase]} role="status">
          {t(`connection.phase.${phase}`)}
        </Badge>
      </div>
      {active && pathId !== null ? (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-fg">
          <dt className="text-fg-muted">{t('connection.via')}</dt>
          <dd>{t(`connection.path.${pathId}.name`)}</dd>
          {info !== null ? (
            <>
              <dt className="text-fg-muted">{t('connection.adapter')}</dt>
              <dd>{info.adapter}</dd>
            </>
          ) : null}
          {info?.firmwareVersion !== undefined ? (
            <>
              <dt className="text-fg-muted">{t('connection.firmware')}</dt>
              <dd>{info.firmwareVersion}</dd>
            </>
          ) : null}
          <dt className="text-fg-muted">{t('connection.battery')}</dt>
          <dd className={lowBattery === true ? 'font-medium text-warning' : undefined}>
            {lowBattery === null
              ? t('connection.batteryUnknown')
              : lowBattery
                ? t('connection.batteryLow')
                : t('connection.batteryOk')}
          </dd>
        </dl>
      ) : null}
      {active && pathId === 'simulator' ? (
        <p className="text-sm text-fg-muted">{t('connection.simulated')}</p>
      ) : null}
      {active && interrupted ? (
        <p className="text-sm text-warning">{t('connection.interrupted')}</p>
      ) : null}
      {active ? (
        <Button
          variant="secondary"
          className="justify-self-start"
          onClick={() => {
            void disconnect();
          }}
        >
          {t('connection.disconnect')}
        </Button>
      ) : null}
    </Card>
  );
}

function Problem({
  paths,
  onConnect,
}: {
  paths: ConnectionPath[];
  onConnect: (id: PathId) => void;
}) {
  const { t, i18n } = useTranslation();
  const problem = useConnection((s) => s.problem);
  const pathId = useConnection((s) => s.pathId);
  if (problem === null) return null;

  const usable = (id: PathId) =>
    id !== pathId && paths.some((p) => p.id === id && p.availability.available);
  const actions = ACTIONS[problem].filter(
    (a) =>
      (a !== 'retry' || pathId !== null) &&
      (a !== 'useLink' || usable('link')) &&
      (a !== 'useSimulator' || usable('simulator')),
  );
  const openExternal = useOpenExternal();
  const urls: Record<LinkAction, string> = {
    // Spec §7.2: the web flasher, in the app language.
    flasher: webFlasherUrl(i18n.language === 'fr' ? 'fr' : 'en'),
    appUpdate: RELEASES_URL,
  };
  const open = (url: string) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (openExternal === null) return;
    event.preventDefault();
    openExternal(url);
  };

  return (
    <Card role="alert" aria-labelledby="problem-title" className="grid gap-2 border-warning">
      <h2 id="problem-title" className="text-lg font-semibold text-fg">
        {t(`connection.problem.${problem}.title`)}
      </h2>
      <p className="text-fg">{t(`connection.problem.${problem}.body`)}</p>
      <div className="flex flex-wrap gap-2">
        {actions.map((action, index) => {
          const variant = index === 0 ? 'primary' : 'secondary';
          if (action === 'flasher' || action === 'appUpdate') {
            return (
              <a
                key={action}
                href={urls[action]}
                target="_blank"
                rel="noreferrer"
                onClick={open(urls[action])}
                className={buttonVariants({ variant })}
              >
                {t(`connection.action.${action}`)}
              </a>
            );
          }
          const target: PathId =
            action === 'useLink'
              ? 'link'
              : action === 'useSimulator'
                ? 'simulator'
                : (pathId ?? 'simulator');
          return (
            <Button
              key={action}
              variant={variant}
              onClick={() => {
                onConnect(target);
              }}
            >
              {t(`connection.action.${action}`)}
            </Button>
          );
        })}
      </div>
    </Card>
  );
}
