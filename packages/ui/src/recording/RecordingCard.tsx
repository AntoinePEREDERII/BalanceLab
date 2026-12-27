/** Record, stop, save and discard (REC-01). Shown as long as there is a recording to keep. */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '../components/Badge.tsx';
import { Button } from '../components/Button.tsx';
import { Card } from '../components/Card.tsx';
import { useConnection } from '../connection/connectionContext.ts';
import { formatDuration } from './formatDuration.ts';
import { useRecording } from './recordingContext.ts';

export function RecordingCard() {
  const { t } = useTranslation();
  const status = useRecording((s) => s.status);
  const interrupted = useRecording((s) => s.interrupted);
  const failed = useRecording((s) => s.failed);
  const start = useRecording((s) => s.start);
  const stop = useRecording((s) => s.stop);
  const save = useRecording((s) => s.save);
  const discard = useRecording((s) => s.discard);
  const canRecord = useConnection((s) => s.phase === 'streaming' && s.recorder !== null);
  const [confirming, setConfirming] = useState(false);
  const kept = status === 'unsaved' || status === 'saving' || status === 'saved';

  return (
    <Card aria-labelledby="recording-title" className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="recording-title" className="text-lg font-semibold text-fg">
          {t('recording.title')}
        </h2>
        <Badge
          tone={status === 'recording' ? 'danger' : status === 'saved' ? 'success' : 'neutral'}
          role="status"
        >
          {t(`recording.status.${status}`)}
        </Badge>
        {status === 'recording' ? <Elapsed /> : null}
        {interrupted ? <Badge tone="warning">{t('quality.interrupted')}</Badge> : null}
      </div>
      {interrupted ? (
        <p className="text-sm text-fg-muted">{t('recording.interruptedBody')}</p>
      ) : null}
      {failed ? (
        <p role="alert" className="font-medium text-danger">
          {t('recording.failed')}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {status === 'recording' ? (
          <Button onClick={stop}>{t('recording.stop')}</Button>
        ) : status === 'idle' || status === 'saved' ? (
          <Button variant="secondary" disabled={!canRecord} onClick={start}>
            {t('recording.start')}
          </Button>
        ) : null}
        {kept ? (
          <Button
            variant={status === 'saved' ? 'secondary' : 'primary'}
            disabled={status === 'saving'}
            onClick={() => {
              setConfirming(false);
              void save();
            }}
          >
            {t(
              failed
                ? 'recording.export'
                : status === 'saved'
                  ? 'recording.saveAgain'
                  : 'recording.save',
            )}
          </Button>
        ) : null}
        {status === 'unsaved' && !confirming ? (
          <Button
            variant="ghost"
            onClick={() => {
              setConfirming(true);
            }}
          >
            {t('recording.discard')}
          </Button>
        ) : null}
        {status === 'unsaved' && confirming ? (
          <Button
            variant="secondary"
            onClick={() => {
              setConfirming(false);
              discard();
            }}
          >
            {t('recording.discardConfirm')}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

function Elapsed() {
  const { t } = useTranslation();
  const startedAt = useRecording((s) => s.startedAt);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 500);
    return () => {
      clearInterval(timer);
    };
  }, []);
  const ms = startedAt === null ? 0 : Math.max(0, now - startedAt.getTime());
  return (
    <span className="text-fg tabular-nums" aria-label={t('recording.elapsed')} role="timer">
      {formatDuration(ms)}
    </span>
  );
}
