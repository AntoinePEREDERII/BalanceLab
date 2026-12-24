/** Quality flags of spec §10.5. Every result carries exactly one (CLAUDE.md, invariant 5). */
export const QUALITY_FLAGS = [
  'complete',
  'interrupted',
  'noisy',
  'low-battery',
  'clipped',
  'overload',
] as const;
export type QualityFlag = (typeof QUALITY_FLAGS)[number];
