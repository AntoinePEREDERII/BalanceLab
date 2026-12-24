import { useTranslation } from 'react-i18next';
import { buttonVariants } from './Button.tsx';
import { Card } from './Card.tsx';

/**
 * What to do about a Bluetooth direct error: `BtError::remedy()` of
 * crates/bl-native-bt, serialised in camelCase (ADR-0005, interface on #57).
 */
export const BLUETOOTH_REMEDIES = [
  'enableSetting',
  'grantPermission',
  'turnBluetoothOn',
  'retryWithSync',
  'reconnect',
  'useLink',
] as const;
export type BluetoothRemedy = (typeof BLUETOOTH_REMEDIES)[number];

export function isBluetoothRemedy(value: unknown): value is BluetoothRemedy {
  return BLUETOOTH_REMEDIES.some((remedy) => remedy === value);
}

/** Spec §11: a clear message, the next step, and the Link as the fallback. */
export function BluetoothErrorPanel({ remedy }: { remedy: BluetoothRemedy }) {
  const { t } = useTranslation();
  return (
    <Card
      role="alert"
      aria-labelledby="bt-error-title"
      className="grid max-w-2xl gap-2 border-warning"
    >
      <h2 id="bt-error-title" className="text-lg font-semibold text-fg">
        {t(`bluetoothError.${remedy}.title`)}
      </h2>
      <p className="text-fg">{t(`bluetoothError.${remedy}.body`)}</p>
      <p className="text-fg-muted">{t('bluetoothError.useLinkHint')}</p>
      {remedy === 'enableSetting' ? (
        <a
          href="#/settings"
          className={buttonVariants({ variant: 'secondary', className: 'justify-self-start' })}
        >
          {t('bluetoothError.openSettings')}
        </a>
      ) : null}
    </Card>
  );
}
