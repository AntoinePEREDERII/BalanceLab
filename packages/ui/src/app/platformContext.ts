import { createContext, useContext } from 'react';

/**
 * Where the UI runs. The desktop app passes its OS; the web build passes
 * nothing. Only options that exist on one OS read it.
 */
export type Platform = 'macos' | 'windows' | 'linux' | 'web';

export const PlatformContext = createContext<Platform>('web');

export function usePlatform(): Platform {
  return useContext(PlatformContext);
}
