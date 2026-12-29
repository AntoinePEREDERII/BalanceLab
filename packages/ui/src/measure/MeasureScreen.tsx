/**
 * Measure screen (MES-01, MES-02): the weight with its stability lock and tare,
 * the four sensors, the COP on
 * our board diagram, and the battery, connection, quality and packet-loss
 * indicators. Every block of results carries the quality flag (spec §10.5).
 * Driven by Frames from packages/device: the UI parses no bytes.
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '../components/Button.tsx';
import { Card } from '../components/Card.tsx';
import { QualityBadge } from '../components/QualityBadge.tsx';
import { useConnection } from '../connection/connectionContext.ts';
import { hrefFor } from '../app/router.ts';
import { RecordingCard } from '../recording/RecordingCard.tsx';
import { useRecording } from '../recording/recordingContext.ts';
import { ReplayCard } from '../recording/ReplayCard.tsx';
import { SimulatorPanel } from '../simulator/SimulatorPanel.tsx';
import { useSimulator } from '../simulator/simulatorContext.ts';
import { BoardDiagram } from './BoardDiagram.tsx';
import { useLiveSnapshot, weighingFor, type AnimationClock } from './useLiveSnapshot.ts';
import { useWeightFormat } from './useWeightFormat.ts';
import { WeightCard } from './WeightCard.tsx';

/** Display order: front row, then back row, as on the diagram (Quad order is TR, BR, TL, BL). */
const SENSORS = [
  { key: 'frontLeft', index: 2 },
  { key: 'frontRight', index: 0 },
  { key: 'backLeft', index: 3 },
  { key: 'backRight', index: 1 },
] as const;

export function MeasureScreen({ clock }: { clock?: AnimationClock } = {}) {
  const { t, i18n } = useTranslation();
  const session = useConnection((s) => s.session);
  const phase = useConnection((s) => s.phase);
  const pathId = useConnection((s) => s.pathId);
  const interrupted = useConnection((s) => s.interrupted);
  const lowBattery = useConnection((s) => s.lowBattery);
  const simulator = useSimulator();
  const replay = useConnection((s) => s.replay);
  const hasRecording = useRecording((s) => s.status !== 'idle');
  const live = phase === 'streaming' || phase === 'reconnecting' || phase === 'ended';
  const snapshot = useLiveSnapshot(live ? session : null, { interrupted, lowBattery }, clock);
  const seq = snapshot?.seq;
  const showSimulator = simulator !== null && pathId === 'simulator';
  // At most once per rendered frame: the controls follow what a scenario does on its own.
  useEffect(() => {
    if (showSimulator && seq !== undefined) simulator.sync();
  }, [showSimulator, simulator, seq]);
  const weight = useWeightFormat();
  const percent = new Intl.NumberFormat(i18n.language, {
    style: 'percent',
    maximumFractionDigits: 1,
  });

  if (!live) {
    return (
      <div className="grid max-w-2xl gap-6">
        <Card aria-labelledby="no-board-title" className="grid gap-3">
          <h2 id="no-board-title" className="text-lg font-semibold text-fg">
            {phase === 'blocked' ? t('measure.blockedTitle') : t('measure.noBoardTitle')}
          </h2>
          <p className="text-fg-muted">
            {phase === 'blocked' ? t('measure.blockedBody') : t('measure.noBoardBody')}
          </p>
          <a
            href={hrefFor('connect')}
            className={buttonVariants({ className: 'justify-self-start' })}
          >
            {t('measure.openConnection')}
          </a>
        </Card>
        {hasRecording ? <RecordingCard /> : null}
      </div>
    );
  }

  return (
    <div className="grid max-w-5xl grid-cols-1 gap-6">
      <WeightCard
        snapshot={snapshot}
        monitor={session === null ? null : weighingFor(session)}
        simulated={pathId === 'simulator' || replay?.recording.header.transport === 'sim'}
      />
      {replay !== null ? <ReplayCard replay={replay} /> : null}
      {replay === null || hasRecording ? <RecordingCard /> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[3fr_2fr]">
        <Card aria-labelledby="cop-title">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="cop-title" className="text-lg font-semibold text-fg">
              {t('measure.cop')}
            </h2>
            {snapshot !== null ? <QualityBadge flag={snapshot.quality} /> : null}
          </div>
          <BoardDiagram cop={snapshot?.cop ?? null} trail={snapshot?.trail ?? []} />
        </Card>

        <div className="grid min-w-0 content-start gap-6">
          <Card aria-labelledby="sensors-title">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 id="sensors-title" className="text-lg font-semibold text-fg">
                {t('measure.sensors')}
              </h2>
              {snapshot !== null ? <QualityBadge flag={snapshot.quality} /> : null}
            </div>
            <dl className="grid grid-cols-2 gap-3">
              {SENSORS.map(({ key, index }) => (
                <div key={key} className="rounded-md bg-surface-muted px-3 py-2">
                  <dt className="text-sm text-fg-muted">{t(`measure.sensor.${key}`)}</dt>
                  <dd
                    className="text-xl font-semibold text-fg tabular-nums"
                    data-testid={`sensor-${key}`}
                  >
                    {snapshot === null ? '–' : weight(snapshot.kg[index])}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card aria-labelledby="indicators-title">
            <h2 id="indicators-title" className="mb-3 text-lg font-semibold text-fg">
              {t('measure.indicators')}
            </h2>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-fg">
              <dt className="text-fg-muted">{t('measure.connection')}</dt>
              <dd>{t(`connection.phase.${phase}`)}</dd>
              <dt className="text-fg-muted">{t('connection.battery')}</dt>
              <dd className={lowBattery === true ? 'font-medium text-warning' : undefined}>
                {lowBattery === null
                  ? t('connection.batteryUnknown')
                  : lowBattery
                    ? t('connection.batteryLow')
                    : t('connection.batteryOk')}
              </dd>
              <dt className="text-fg-muted">{t('measure.button')}</dt>
              <dd data-testid="front-button">
                {snapshot?.button === true ? t('measure.buttonDown') : t('measure.buttonUp')}
              </dd>
              <dt className="text-fg-muted">{t('measure.packetLoss')}</dt>
              <dd data-testid="packet-loss">
                {snapshot === null ? '–' : percent.format(snapshot.lossRate)}
              </dd>
              <dt className="text-fg-muted">{t('measure.gaps')}</dt>
              <dd>{snapshot?.gaps ?? 0}</dd>
            </dl>
          </Card>
        </div>
      </div>
      <p className="text-sm text-fg-muted">{t('measure.limits')}</p>
      {showSimulator ? <SimulatorPanel simulator={simulator} /> : null}
    </div>
  );
}
