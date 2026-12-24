import { createContext, useContext } from 'react';
import type { SimulatorController } from './simulatorController.ts';

/** Null in production desktop builds: the panel is not shown there (#23). */
export const SimulatorContext = createContext<SimulatorController | null>(null);

export function useSimulator(): SimulatorController | null {
  return useContext(SimulatorContext);
}
