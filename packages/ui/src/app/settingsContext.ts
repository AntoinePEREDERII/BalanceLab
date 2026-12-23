import { createContext, useContext } from 'react';
import { useStore, type StoreApi } from 'zustand';
import type { SettingsState } from '../settings.ts';

export const SettingsContext = createContext<StoreApi<SettingsState> | null>(null);

export function useSettings<T>(selector: (state: SettingsState) => T): T {
  const store = useContext(SettingsContext);
  if (store === null) throw new Error('useSettings needs a <SettingsContext> provider');
  return useStore(store, selector);
}
