import { useEffect, useReducer, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { BluetoothIcon, CheckIcon, CircleIcon, LoaderIcon } from 'lucide-react';
import { Button } from '../components/Button.tsx';
import { Card } from '../components/Card.tsx';
import { cn } from '../lib/cn.ts';
import {
  initialPairing,
  pairingReducer,
  stageOf,
  STAGES,
  type PairingBridge,
  type PairingState,
  type PairingStep,
} from './pairing.ts';

export interface PairingAssistantProps {
  bridge: PairingBridge;
  /** The person chose the Link instead (spec §7.1, §11). */
  onUseLink: () => void;
  /** Pairing succeeded; the caller moves on to connecting. */
  onPaired?: () => void;
}

/** In-app Bluetooth pairing assistant (#68, CON-02; spec §7.3, §11). */
export function PairingAssistant({ bridge, onUseLink, onPaired }: PairingAssistantProps) {
  const { t } = useTranslation();
  const [state, dispatch] = useReducer(pairingReducer, initialPairing);
  const controller = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );

  const start = () => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    dispatch({ type: 'start' });
    bridge
      .pair({
        signal: abort.signal,
        onStep: (step) => {
          dispatch({ type: 'step', step });
        },
      })
      .then(
        (outcome) => {
          dispatch({ type: 'success', outcome });
          onPaired?.();
        },
        (error: unknown) => {
          dispatch({ type: 'fail', error });
        },
      );
  };

  const cancel = () => {
    controller.current?.abort();
  };

  return (
    <Card aria-labelledby="pairing-title" className="grid max-w-2xl gap-4">
      <h2 id="pairing-title" className="flex items-center gap-2 text-xl font-semibold text-fg">
        <BluetoothIcon aria-hidden="true" className="size-6 text-primary" />
        {state.phase === 'paired' ? t('pairing.pairedTitle') : t('pairing.title')}
      </h2>
      {state.phase === 'idle' ? <Intro onStart={start} /> : null}
      {state.phase === 'running' ? <Running state={state} onCancel={cancel} /> : null}
      {state.phase === 'paired' ? <p className="text-fg">{t('pairing.pairedBody')}</p> : null}
      {state.phase === 'failed' ? (
        <Failed state={state} onRetry={start} onUseLink={onUseLink} />
      ) : null}
    </Card>
  );
}

function Intro({ onStart }: { onStart: () => void }) {
  const { t } = useTranslation();
  const steps = t('pairing.prepare', { returnObjects: true }) as string[];
  return (
    <>
      <p className="text-fg-muted">{t('pairing.intro')}</p>
      <ol className="ml-6 grid list-decimal gap-1 text-fg">
        {steps.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ol>
      <Button className="justify-self-start" onClick={onStart}>
        {t('pairing.start')}
      </Button>
    </>
  );
}

function stepText(t: ReturnType<typeof useTranslation>['t'], step: PairingStep | undefined) {
  if (step === undefined) return t('pairing.step.starting');
  switch (step.step) {
    case 'scanning':
      return t('pairing.step.scanning', { round: step.round });
    case 'authenticating':
      return t('pairing.step.authenticating', { attempt: step.attempt });
    default:
      return t(`pairing.step.${step.step}`);
  }
}

function Running({ state, onCancel }: { state: PairingState; onCancel: () => void }) {
  const { t } = useTranslation();
  const currentIndex = state.step === undefined ? 0 : STAGES.indexOf(stageOf(state.step));
  return (
    <>
      <ol aria-label={t('pairing.progressLabel')} className="grid gap-2">
        {STAGES.map((stage, index) => {
          const stageState =
            index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'pending';
          const Icon =
            stageState === 'done' ? CheckIcon : stageState === 'current' ? LoaderIcon : CircleIcon;
          return (
            <li
              key={stage}
              data-state={stageState}
              className={cn(
                'flex items-center gap-3',
                stageState === 'pending' ? 'text-fg-muted' : 'text-fg',
                stageState === 'current' && 'font-semibold',
              )}
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  'size-5 shrink-0',
                  stageState === 'done' && 'text-success',
                  stageState === 'current' && 'text-primary motion-safe:animate-spin',
                )}
              />
              {t(`pairing.stage.${stage}`)}
              <span className="sr-only"> ({t(`pairing.stageState.${stageState}`)})</span>
            </li>
          );
        })}
      </ol>
      <p role="status" className="text-fg-muted">
        {stepText(t, state.step)}
      </p>
      <Button variant="secondary" className="justify-self-start" onClick={onCancel}>
        {t('pairing.cancel')}
      </Button>
    </>
  );
}

function Failed({
  state,
  onRetry,
  onUseLink,
}: {
  state: PairingState;
  onRetry: () => void;
  onUseLink: () => void;
}) {
  const { t } = useTranslation();
  const failure = state.failure;
  if (failure === undefined) return null;
  const diagnostics = failure.diagnostics.map((line) => `${String(line.tMs)} ms  ${line.event}`);
  return (
    <>
      <div role="alert" className="grid gap-2 rounded-md border border-warning bg-warning-bg p-4">
        <p className="font-semibold text-warning">{t('pairing.failedTitle')}</p>
        <p className="text-fg">{t(`pairing.failure.${failure.failure}`)}</p>
        {failure.advice.length > 0 ? (
          <>
            <p className="font-medium text-fg">{t('pairing.adviceTitle')}</p>
            <ul className="ml-6 grid list-disc gap-1 text-fg">
              {failure.advice.map((id) => (
                <li key={id}>{t(`pairing.advice.${id}`)}</li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-3">
        <Button onClick={onRetry}>{t('pairing.retry')}</Button>
        <Button variant="secondary" onClick={onUseLink}>
          {t('pairing.useLink')}
        </Button>
      </div>
      {diagnostics.length > 0 ? (
        <details className="text-fg">
          <summary className="cursor-pointer font-medium">{t('pairing.diagnostics')}</summary>
          <p className="my-2 text-fg-muted">{t('pairing.diagnosticsHint')}</p>
          <pre
            data-testid="pairing-diagnostics"
            tabIndex={0}
            className="max-h-48 overflow-auto rounded-md border border-border bg-surface-muted p-3 text-sm whitespace-pre-wrap"
          >
            {diagnostics.join('\n')}
          </pre>
        </details>
      ) : null}
    </>
  );
}
