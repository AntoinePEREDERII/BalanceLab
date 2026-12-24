import type { QualityFlag } from '@balancelab/signal';
import { useTranslation } from 'react-i18next';
import { Badge, type BadgeProps } from './Badge.tsx';

const TONES: Record<QualityFlag, NonNullable<BadgeProps['tone']>> = {
  complete: 'success',
  interrupted: 'warning',
  noisy: 'warning',
  'low-battery': 'warning',
  clipped: 'danger',
  overload: 'danger',
};

/**
 * Every result is shown with a quality flag (spec §10.5). It
 * is always written out, so it never relies on colour alone.
 */
export function QualityBadge({ flag }: { flag: QualityFlag }) {
  const { t } = useTranslation();
  return (
    <Badge tone={TONES[flag]} data-quality={flag}>
      <span className="sr-only">{t('quality.label')}: </span>
      {t(`quality.${flag}`)}
    </Badge>
  );
}
