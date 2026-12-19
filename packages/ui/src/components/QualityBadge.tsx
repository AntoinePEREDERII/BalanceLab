import { useTranslation } from 'react-i18next';
import { Badge, type BadgeProps } from './Badge.tsx';

/**
 * Quality flags of spec §10.5. Every result is shown with one
 * (.claude/rules/medical-and-trademark.md). The type moves to
 * packages/clinical once that package defines it.
 */
export const QUALITY_FLAGS = [
  'complete',
  'interrupted',
  'noisy',
  'low-battery',
  'clipped',
  'overload',
] as const;
export type QualityFlag = (typeof QUALITY_FLAGS)[number];

const TONES: Record<QualityFlag, NonNullable<BadgeProps['tone']>> = {
  complete: 'success',
  interrupted: 'warning',
  noisy: 'warning',
  'low-battery': 'warning',
  clipped: 'danger',
  overload: 'danger',
};

/** The flag is always written out, so it never relies on colour alone. */
export function QualityBadge({ flag }: { flag: QualityFlag }) {
  const { t } = useTranslation();
  return (
    <Badge tone={TONES[flag]} data-quality={flag}>
      <span className="sr-only">{t('quality.label')}: </span>
      {t(`quality.${flag}`)}
    </Badge>
  );
}
