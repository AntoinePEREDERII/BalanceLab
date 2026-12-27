import { createContext, useContext } from 'react';

/**
 * How the shell opens a web page outside the app. The desktop app passes one
 * that opens the system browser, because its window cannot open new tabs. The
 * web build passes nothing: links then open in a new tab as usual.
 */
export type OpenExternal = (url: string) => void;

export const OpenExternalContext = createContext<OpenExternal | null>(null);

export function useOpenExternal(): OpenExternal | null {
  return useContext(OpenExternalContext);
}
