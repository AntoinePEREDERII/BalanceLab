export { App, type AppProps } from './App.tsx';
export { type Platform } from './app/platformContext.ts';
export { UiProvider } from './app/UiProvider.tsx';
export { Badge, type BadgeProps } from './components/Badge.tsx';
export {
  BLUETOOTH_REMEDIES,
  BluetoothErrorPanel,
  isBluetoothRemedy,
  type BluetoothRemedy,
} from './components/BluetoothErrorPanel.tsx';
export { Button, buttonVariants, type ButtonProps } from './components/Button.tsx';
export { Card, CardTitle } from './components/Card.tsx';
export {
  createConnectionStore,
  type ConnectionPhase,
  type ConnectionState,
  type ConnectionStore,
  type ConnectionStoreOptions,
} from './connection/connection.ts';
export { useConnection } from './connection/connectionContext.ts';
export { ConnectionScreen } from './connection/ConnectionScreen.tsx';
export {
  PATH_IDS,
  UNAVAILABLE_REASONS,
  type ConnectionPath,
  type PathAvailability,
  type PathChoice,
  type PathId,
  type UnavailableReason,
} from './connection/paths.ts';
export {
  CONNECTION_PROBLEMS,
  ConnectionProblemError,
  toConnectionProblem,
  type ConnectionProblem,
} from './connection/problems.ts';
export {
  replayFromFile,
  SIMULATOR_DEMO_LOAD_KG,
  standardPaths,
  tauriSerialLink,
  webSerialLink,
  type StandardPathsOptions,
} from './connection/standardPaths.ts';
export type { OpenExternal } from './app/externalLinks.ts';
export type { WebSerialLike } from '@balancelab/transport';
export { QUALITY_FLAGS, type QualityFlag } from '@balancelab/signal';
export { QualityBadge } from './components/QualityBadge.tsx';
export { SegmentedControl, type SegmentedControlProps } from './components/SegmentedControl.tsx';
export { Switch, type SwitchProps } from './components/Switch.tsx';
export { MeasureScreen } from './measure/MeasureScreen.tsx';
export {
  createSimulatorController,
  SIMULATOR_DEMO_BODY,
  SIMULATOR_SCENARIOS,
  type SimulatorLive,
  type SimulatorController,
  type SimulatorControllerOptions,
  type SimulatorScenario,
} from './simulator/simulatorController.ts';
export { MEDICAL_DISCLAIMER, TRADEMARK_NOTICE } from './i18n/texts.ts';
export type { SaveFile, SaveResult } from './recording/recording.ts';
export { cn } from './lib/cn.ts';
export { PairingAssistant, type PairingAssistantProps } from './pairing/PairingAssistant.tsx';
export {
  FAILURE_ADVICE,
  PAIRING_FAILURES,
  type DiagnosticLine,
  type FailureAdviceId,
  type PairingBridge,
  type PairingFailureId,
  type PairingOptions,
  type PairingOutcome,
  type PairingStep,
} from './pairing/pairing.ts';
export { SCREENS, visibleScreens, type Screen } from './screens.ts';
