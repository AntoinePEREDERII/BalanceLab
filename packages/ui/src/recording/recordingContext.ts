import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import type { RecordingState, RecordingStore } from './recording.ts';

export const RecordingContext = createContext<RecordingStore | null>(null);

export function useRecording<T>(selector: (state: RecordingState) => T): T {
  const store = useContext(RecordingContext);
  if (store === null) throw new Error('useRecording needs a <RecordingContext> provider');
  return useStore(store, selector);
}
