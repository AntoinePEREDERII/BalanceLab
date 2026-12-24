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
export { QUALITY_FLAGS, QualityBadge, type QualityFlag } from './components/QualityBadge.tsx';
export { SegmentedControl, type SegmentedControlProps } from './components/SegmentedControl.tsx';
export { Switch, type SwitchProps } from './components/Switch.tsx';
export { MEDICAL_DISCLAIMER, TRADEMARK_NOTICE } from './i18n/texts.ts';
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
