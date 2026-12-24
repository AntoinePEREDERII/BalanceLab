import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { ConnectionState, ConnectionStore } from './connection.ts';
import type { ConnectionPath } from './paths.ts';

export interface ConnectionContextValue {
  store: ConnectionStore;
  paths: readonly ConnectionPath[];
}

export const ConnectionContext = createContext<ConnectionContextValue | null>(null);

function useConnectionContext(): ConnectionContextValue {
  const value = useContext(ConnectionContext);
  if (value === null) throw new Error('useConnection needs a <ConnectionContext> provider');
  return value;
}

export function useConnection<T>(selector: (state: ConnectionState) => T): T {
  return useStore(useConnectionContext().store, selector);
}

export function useConnectionPaths(): readonly ConnectionPath[] {
  return useConnectionContext().paths;
}
