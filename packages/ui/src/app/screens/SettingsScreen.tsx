import { useTranslation } from 'react-i18next';
import { Card, CardTitle } from '../../components/Card.tsx';
import { SegmentedControl } from '../../components/SegmentedControl.tsx';
import { Switch } from '../../components/Switch.tsx';
import { LANGUAGES } from '../../i18n/index.ts';
import { THEME_PREFERENCES } from '../../theme/theme.ts';
import { usePlatform } from '../platformContext.ts';
import { useSettings } from '../settingsContext.ts';

export function SettingsScreen() {
  const { t } = useTranslation();
  const language = useSettings((s) => s.language);
  const theme = useSettings((s) => s.theme);
  const showLab = useSettings((s) => s.showLab);
  const macosBluetoothDirect = useSettings((s) => s.macosBluetoothDirect);
  const showDiagnostics = useSettings((s) => s.showDiagnostics);
  const platform = usePlatform();
  const update = useSettings((s) => s.update);

  return (
    <div className="grid max-w-2xl gap-4">
      <Card aria-labelledby="settings-display">
        <CardTitle id="settings-display">{t('settings.display')}</CardTitle>
        <div className="grid gap-5">
          <SegmentedControl
            legend={t('settings.language')}
            value={language}
            options={LANGUAGES.map((value) => ({
              value,
              label: t(`settings.languageNames.${value}`),
            }))}
            onChange={(value) => {
              update({ language: value });
            }}
          />
          <SegmentedControl
            legend={t('settings.theme')}
            value={theme}
            options={THEME_PREFERENCES.map((value) => ({
              value,
              label: t(`settings.themes.${value}`),
            }))}
            onChange={(value) => {
              update({ theme: value });
            }}
          />
        </div>
      </Card>
      <Card aria-labelledby="settings-experimental">
        <CardTitle id="settings-experimental">{t('settings.experimental')}</CardTitle>
        <Switch
          label={t('settings.showLab')}
          checked={showLab}
          onChange={(checked) => {
            update({ showLab: checked });
          }}
        />
        {platform === 'macos' ? (
          <div className="mt-2">
            <Switch
              label={t('settings.macosBluetoothDirect')}
              checked={macosBluetoothDirect}
              onChange={(checked) => {
                update({ macosBluetoothDirect: checked });
              }}
            />
            <p className="ml-14 text-fg-muted">{t('settings.macosBluetoothDirectHint')}</p>
          </div>
        ) : null}
        <div className="mt-2">
          <Switch
            label={t('settings.showDiagnostics')}
            checked={showDiagnostics}
            onChange={(checked) => {
              update({ showDiagnostics: checked });
            }}
          />
          <p className="ml-14 text-fg-muted">{t('settings.showDiagnosticsHint')}</p>
        </div>
      </Card>
    </div>
  );
}
