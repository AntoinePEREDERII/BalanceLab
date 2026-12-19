import { useTranslation } from 'react-i18next';
import { buttonVariants } from '../../components/Button.tsx';
import { Card } from '../../components/Card.tsx';
import { hrefFor } from '../router.ts';
import { SCREEN_ICONS } from '../icons.ts';

const MODULES = ['measure', 'health', 'games', 'controller'] as const;

export function HomeScreen() {
  const { t } = useTranslation();
  return (
    <>
      <p className="mb-6 max-w-2xl text-lg text-fg-muted">{t('home.intro')}</p>
      <h2 className="mb-3 text-lg font-semibold text-fg">{t('home.modules')}</h2>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {MODULES.map((module) => {
          const Icon = SCREEN_ICONS[module];
          return (
            <li key={module} className="flex">
              <Card className="flex flex-1 flex-col" aria-labelledby={`module-${module}`}>
                <Icon aria-hidden="true" className="mb-3 size-7 text-primary" />
                <h3 id={`module-${module}`} className="mb-1 font-semibold text-fg">
                  {t(`nav.${module}`)}
                </h3>
                <p className="mb-4 flex-1 text-fg-muted">{t(`home.${module}`)}</p>
                <a
                  href={hrefFor(module)}
                  className={buttonVariants({ variant: 'secondary', size: 'sm' })}
                  aria-label={`${t('home.open')}: ${t(`nav.${module}`)}`}
                >
                  {t('home.open')}
                </a>
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}
