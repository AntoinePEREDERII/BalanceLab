/**
 * Simulator control panel (spec §9, #23): pick a scenario, see and set the
 * seed, restart with it, press the front button or drop the connection.
 * Shown in the web demo and in desktop dev mode only.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { Button } from '../components/Button.tsx';
import { Card } from '../components/Card.tsx';
import { useConnection } from '../connection/connectionContext.ts';
import { SIMULATOR_SCENARIOS, type SimulatorController } from './simulatorController.ts';

export function SimulatorPanel({ simulator }: { simulator: SimulatorController }) {
  const { t } = useTranslation();
  const scenario = useStore(simulator.store, (s) => s.scenario);
  const seed = useStore(simulator.store, (s) => s.seed);
  const connect = useConnection((s) => s.connect);
  const [seedText, setSeedText] = useState(String(seed));
  const restart = () => {
    void connect('simulator');
  };

  return (
    <Card aria-labelledby="sim-panel-title" className="grid gap-4" data-testid="simulator-panel">
      <div>
        <h2 id="sim-panel-title" className="text-lg font-semibold text-fg">
          {t('simulator.title')}
        </h2>
        <p className="text-sm text-fg-muted">{t('simulator.intro')}</p>
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <label className="grid gap-1 text-sm text-fg">
          {t('simulator.scenario')}
          <select
            className="min-h-11 rounded-md border border-border bg-surface px-3 text-fg"
            value={scenario}
            onChange={(event) => {
              simulator.setScenario(event.currentTarget.value as typeof scenario);
              restart();
            }}
          >
            {SIMULATOR_SCENARIOS.map((name) => (
              <option key={name} value={name}>
                {t(`simulator.scenarios.${name}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm text-fg">
          {t('simulator.seed')}
          <input
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            className="min-h-11 w-32 rounded-md border border-border bg-surface px-3 text-fg tabular-nums"
            value={seedText}
            onChange={(event) => {
              setSeedText(event.currentTarget.value);
            }}
          />
        </label>
        <Button
          variant="secondary"
          onClick={() => {
            const next = Number(seedText);
            simulator.setSeed(next);
            setSeedText(String(simulator.store.getState().seed));
            restart();
          }}
        >
          {t('simulator.restart')}
        </Button>
      </div>
      <p className="text-sm text-fg" data-testid="simulator-seed">
        {t('simulator.running', {
          scenario: t(`simulator.scenarios.${scenario}`),
          seed: String(seed),
        })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={simulator.pressButton}>
          {t('simulator.pressButton')}
        </Button>
        <Button variant="secondary" onClick={simulator.dropConnection}>
          {t('simulator.drop')}
        </Button>
      </div>
    </Card>
  );
}
