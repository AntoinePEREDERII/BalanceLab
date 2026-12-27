/** Play, pause, speed and position of a replayed recording (REC-01). */
import type { ReplayTransport } from '@balancelab/transport';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../components/Button.tsx';
import { Card } from '../components/Card.tsx';
import { SegmentedControl } from '../components/SegmentedControl.tsx';
import { useConnection } from '../connection/connectionContext.ts';
import { formatDuration } from './formatDuration.ts';

const SPEEDS = ['0.5', '1', '2', '4'] as const;
type Speed = (typeof SPEEDS)[number];

export function ReplayCard({ replay }: { replay: ReplayTransport }) {
  const { t, i18n } = useTranslation();
  const ended = useConnection((s) => s.phase === 'ended');
  const restart = useConnection((s) => s.restart);
  const [paused, setPaused] = useState(replay.paused);
  const [speed, setSpeed] = useState<Speed>(
    () => SPEEDS.find((s) => Number(s) === replay.speed) ?? '1',
  );
  const positionMs = usePosition(replay, ended);
  const position = t('replay.position', {
    position: formatDuration(positionMs),
    duration: formatDuration(replay.durationMs),
  });

  return (
    <Card aria-labelledby="replay-title" className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="replay-title" className="text-lg font-semibold text-fg">
          {t('replay.title')}
        </h2>
        <span className="text-fg tabular-nums">{position}</span>
      </div>
      <progress
        className="h-2 w-full appearance-none overflow-hidden rounded-full bg-surface-muted [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-surface-muted [&::-webkit-progress-value]:bg-primary"
        aria-label={t('replay.progress')}
        max={Math.max(1, replay.durationMs)}
        value={positionMs}
      />
      <div className="flex flex-wrap items-end gap-3">
        {ended ? (
          <Button
            onClick={() => {
              void restart();
            }}
          >
            {t('replay.again')}
          </Button>
        ) : (
          <Button
            onClick={() => {
              if (paused) replay.resume();
              else replay.pause();
              setPaused(!paused);
            }}
          >
            {t(paused ? 'replay.play' : 'replay.pause')}
          </Button>
        )}
        <SegmentedControl
          legend={t('replay.speed')}
          value={speed}
          options={SPEEDS.map((value) => ({
            value,
            label: `${new Intl.NumberFormat(i18n.language).format(Number(value))}×`,
          }))}
          onChange={(value) => {
            replay.setSpeed(Number(value));
            setSpeed(value);
          }}
        />
      </div>
    </Card>
  );
}

function usePosition(replay: ReplayTransport, ended: boolean): number {
  const [positionMs, setPositionMs] = useState(replay.positionMs);
  useEffect(() => {
    const timer = setInterval(() => {
      setPositionMs(replay.positionMs);
    }, 200);
    return () => {
      clearInterval(timer);
    };
  }, [replay]);
  return ended ? replay.durationMs : positionMs;
}
