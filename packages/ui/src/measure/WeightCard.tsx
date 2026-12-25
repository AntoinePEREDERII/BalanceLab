/**
 * The weight (MES-02, spec §10.2): live while the person moves, then locked on
 * the stable mean, with the tare and the unit. Always with a quality flag.
 */
import type { WeighingMonitor } from '@balancelab/signal';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../app/settingsContext.ts';
import { Badge } from '../components/Badge.tsx';
import { Button } from '../components/Button.tsx';
import { Card } from '../components/Card.tsx';
import { QualityBadge } from '../components/QualityBadge.tsx';
import { SegmentedControl } from '../components/SegmentedControl.tsx';
import { WEIGHT_UNITS } from '../settings.ts';
import type { LiveSnapshot } from './liveView.ts';
import { useWeightFormat } from './useWeightFormat.ts';

export interface WeightCardProps {
  snapshot: LiveSnapshot | null;
  monitor: WeighingMonitor | null;
  simulated: boolean;
}

export function WeightCard({ snapshot, monitor, simulated }: WeightCardProps) {
  const { t } = useTranslation();
  const weight = useWeightFormat();
  const unit = useSettings((s) => s.weightUnit);
  const update = useSettings((s) => s.update);
  // The monitor lives outside React: this state also renders the result of a press at once.
  const [lastPress, setLastPress] = useState<'none' | 'done' | 'refused' | 'cleared'>('none');
  const locked = snapshot?.weighing.locked ?? null;
  const phase = snapshot?.weighing.phase ?? 'measuring';
  const tareKg = (monitor?.tareKg ?? []).reduce((a, b) => a + b, 0);
  const tared = monitor?.tareKg.some((kg) => kg !== 0) ?? false;

  return (
    <Card aria-labelledby="total-title" className="grid gap-4">
      <div className="flex flex-wrap items-center gap-4">
        <h2 id="total-title" className="text-lg font-semibold text-fg">
          {t('measure.total')}
        </h2>
        <p className="text-4xl font-bold text-fg tabular-nums" data-testid="total-kg">
          {snapshot === null ? '–' : weight(locked?.kg ?? snapshot.totalKg)}
        </p>
        <Badge tone={phase === 'locked' ? 'success' : 'neutral'} data-testid="weighing-phase">
          {t(`measure.phase.${phase}`)}
        </Badge>
        {snapshot !== null ? <QualityBadge flag={locked?.quality ?? snapshot.quality} /> : null}
        {simulated ? <Badge tone="info">{t('measure.simulated')}</Badge> : null}
        {/* Announced once per lock: the live value would never stop talking. */}
        <p role="status" className="sr-only" data-testid="weight-announcement">
          {locked === null
            ? ''
            : t('measure.stableWeight', {
                weight: weight(locked.kg),
                quality: t(`quality.${locked.quality}`),
              })}
        </p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <SegmentedControl
          legend={t('measure.unit')}
          value={unit}
          options={WEIGHT_UNITS.map((value) => ({ value, label: value }))}
          onChange={(value) => {
            update({ weightUnit: value });
          }}
        />
        <Button
          variant="secondary"
          onClick={() => {
            setLastPress(monitor?.tare() === true ? 'done' : 'refused');
          }}
        >
          {t('measure.tare')}
        </Button>
        {tared ? (
          <Button
            variant="ghost"
            onClick={() => {
              monitor?.clearTare();
              setLastPress('cleared');
            }}
          >
            {t('measure.clearTare')}
          </Button>
        ) : null}
        <p role="status" className="min-h-6 pb-2.5 text-fg-muted">
          {lastPress === 'refused'
            ? t('measure.tareRefused')
            : tared
              ? t('measure.tareSet', { weight: weight(tareKg) })
              : ''}
        </p>
      </div>
    </Card>
  );
}
