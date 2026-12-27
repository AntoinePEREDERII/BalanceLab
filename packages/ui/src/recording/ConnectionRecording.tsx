/**
 * Recording on the Connection screen (#126): the option that records the
 * connection itself, and the recording it leaves, also after a failure.
 */
import { useTranslation } from 'react-i18next';
import { Switch } from '../components/Switch.tsx';
import { RecordingCard } from './RecordingCard.tsx';
import { useRecording } from './recordingContext.ts';

export function ConnectionRecording() {
  const { t } = useTranslation();
  const fromStart = useRecording((s) => s.fromStart);
  const setFromStart = useRecording((s) => s.setFromStart);
  const status = useRecording((s) => s.status);
  const unsaved = status === 'unsaved' || status === 'saving';

  return (
    <div className="grid gap-3">
      <div>
        <Switch label={t('recording.fromStart')} checked={fromStart} onChange={setFromStart} />
        <p className="text-sm text-fg-muted">{t('recording.fromStartHint')}</p>
      </div>
      {fromStart && unsaved ? (
        <p role="status" className="text-sm font-medium text-warning">
          {t('recording.fromStartBlocked')}
        </p>
      ) : null}
      {status === 'idle' ? null : <RecordingCard />}
    </div>
  );
}
