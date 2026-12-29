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
import {
  SIMULATOR_SCENARIOS,
  type SimulatorController,
  type SimulatorLive,
} from './simulatorController.ts';

export function SimulatorPanel({ simulator }: { simulator: SimulatorController }) {
  const { t } = useTranslation();
  const scenario = useStore(simulator.store, (s) => s.scenario);
  const seed = useStore(simulator.store, (s) => s.seed);
  const live = useStore(simulator.store, (s) => s.live);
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
            className="min-h-11 w-full min-w-0 rounded-md border border-border bg-surface px-3 text-fg"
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
      {live !== null ? <LiveControls simulator={simulator} live={live} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={simulator.stepOn} disabled={live?.onBoard !== false}>
          {t('simulator.stepOn')}
        </Button>
        <Button variant="secondary" onClick={simulator.stepOff} disabled={live?.onBoard !== true}>
          {t('simulator.stepOff')}
        </Button>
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

function LiveControls({
  simulator,
  live,
}: {
  simulator: SimulatorController;
  live: SimulatorLive;
}) {
  const { t } = useTranslation();
  const hex = (n: number) => `0x${n.toString(16).toUpperCase().padStart(2, '0')}`;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Slider
        id="sim-mass"
        label={t('simulator.mass')}
        value={live.massKg}
        min={0}
        max={150}
        step={1}
        display={`${String(live.massKg)} kg`}
        onChange={simulator.setMass}
      />
      <Slider
        id="sim-sway"
        label={t('simulator.sway')}
        value={live.swayScale}
        min={0}
        max={3}
        step={0.1}
        display={`× ${live.swayScale.toFixed(1)}`}
        onChange={simulator.setSwayScale}
      />
      <Slider
        id="sim-cop-x"
        label={t('simulator.copX')}
        value={live.copOffsetMm.x}
        min={-150}
        max={150}
        step={1}
        display={`${String(live.copOffsetMm.x)} mm`}
        onChange={(x) => {
          simulator.setCopOffset({ x, y: live.copOffsetMm.y });
        }}
      />
      <Slider
        id="sim-cop-y"
        label={t('simulator.copY')}
        value={live.copOffsetMm.y}
        min={-80}
        max={80}
        step={1}
        display={`${String(live.copOffsetMm.y)} mm`}
        onChange={(y) => {
          simulator.setCopOffset({ x: live.copOffsetMm.x, y });
        }}
      />
      <Slider
        id="sim-noise"
        label={t('simulator.noise')}
        value={live.noiseRaw}
        min={0}
        max={20}
        step={1}
        display={t('simulator.counts', { count: live.noiseRaw })}
        onChange={simulator.setNoise}
      />
      <Slider
        id="sim-battery"
        label={t('simulator.battery')}
        value={live.batteryRaw}
        min={0x60}
        max={0xc8}
        step={1}
        display={hex(live.batteryRaw)}
        onChange={simulator.setBatteryRaw}
      />
    </div>
  );
}

function Slider({
  id,
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <label htmlFor={id} className="text-fg">
          {label}
        </label>
        <output htmlFor={id} className="text-fg-muted tabular-nums" data-testid={`${id}-value`}>
          {display}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        className="accent-primary min-h-11"
        onChange={(event) => {
          onChange(Number(event.currentTarget.value));
        }}
      />
    </div>
  );
}
