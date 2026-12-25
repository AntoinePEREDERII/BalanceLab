import { createSimulatorController, type SimulatorController } from '@balancelab/ui';

/**
 * The simulator control panel (#23) exists in desktop dev mode only: a
 * production build passes no controller, so the panel never renders.
 */
export function desktopSimulator(dev: boolean): SimulatorController | undefined {
  return dev ? createSimulatorController() : undefined;
}
