// Display data for the research and expedition windows (layout only; costs, effects and rules live in the sim data).
import type { PathogenFamily } from '../core/commands';

export const RESEARCH_BRANCHES = [
  'pathogen',
  'weapons',
  'construction',
  'logistics',
  'recon',
  'other',
] as const;
export type ResearchBranch = (typeof RESEARCH_BRANCHES)[number];

/** Branch per research id (GDD 6 Forschung in der Mission); unknown ids land in "other". */
export const RESEARCH_BRANCH: Record<string, ResearchBranch> = {
  genomeSequencing: 'pathogen',
};

export const branchOf = (id: string): ResearchBranch => RESEARCH_BRANCH[id] ?? 'other';

/** Samples shown as chips in this order. */
export const SAMPLE_FAMILIES: readonly Exclude<PathogenFamily, 'nanotech'>[] = [
  'viral',
  'bacterial',
  'fungal',
  'parasitic',
  'chemical',
];

/** Risk bands for the label: below `low` is low, below `high` medium, else high. */
export const RISK_BANDS = { low: 0.25, high: 0.55 } as const;
