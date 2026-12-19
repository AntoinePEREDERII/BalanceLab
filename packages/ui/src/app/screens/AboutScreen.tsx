import { useTranslation } from 'react-i18next';
import { Card } from '../../components/Card.tsx';

export function AboutScreen({ versionLabel }: { versionLabel: string }) {
  const { t } = useTranslation();
  return (
    <Card className="grid max-w-2xl gap-3">
      <p className="font-semibold text-fg" data-testid="medical-disclaimer">
        {t('about.disclaimer')}
      </p>
      <p className="text-fg" data-testid="trademark-notice">
        {t('about.trademark')}
      </p>
      <p className="text-fg-muted">{t('about.license')}</p>
      {versionLabel === '' ? null : <p className="text-fg-muted">{versionLabel}</p>}
    </Card>
  );
}
