/** Virtual board, virtual Link, body model, scenarios and faults. */
export const PACKAGE_NAME = '@balancelab/simulator';

export {
  BodySimulator,
  bodyStateAt,
  loadsFor,
  SWAY_CONDITIONS,
  type BodyConfig,
  type BodyControlState,
  type BodyEvent,
  type BodySimulatorOptions,
  type BodyState,
  type BodyUpdate,
  type ConditionName,
  type SwayCondition,
} from './body.ts';
export { createPrng, type Prng } from './prng.ts';
export {
  SCENARIOS,
  startScenario,
  type RunningScenario,
  type ScenarioDefinition,
  type ScenarioName,
} from './scenarios.ts';
export { DEFAULT_PROFILE, makeProfile, rawFromKg, type BoardProfile } from './profile.ts';
export {
  SimTransport,
  SimTransportError,
  type SimTransportErrorCode,
  type SimTransportOptions,
} from './sim-transport.ts';
export {
  createIntervalSource,
  PRT15_LITERATURE_TIMING,
  type IntervalCluster,
  type TimingModel,
  type TimingRegime,
} from './timing.ts';
export { VirtualBoard, type PowerOffReason, type VirtualBoardOptions } from './virtual-board.ts';
export {
  HCI_STATUS,
  VirtualLink,
  type VirtualLinkFaults,
  type VirtualLinkOptions,
} from './virtual-link.ts';
