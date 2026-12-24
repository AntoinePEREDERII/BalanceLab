/** Resampling, filters, centre of pressure and weighing stability. */
export const PACKAGE_NAME = '@balancelab/signal';

export { QUALITY_FLAGS, type QualityFlag } from './quality.ts';
export {
  correctionFactor,
  DEFAULT_WEIGHING,
  kgToLb,
  WeighingMonitor,
  type LockedWeight,
  type WeighingOptions,
  type WeighingState,
} from './weighing.ts';
