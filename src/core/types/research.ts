// Research, samples, vaccine, mutations, expeditions and codex as seen by the UI (GDD 6, 8, 15).
import type { PathogenFamily } from '../commands';

/** Damage categories the mutation system measures (GDD 8 Mutierende Horde). */
export const DAMAGE_TYPES = [
  'smallArms',
  'heavyArms',
  'explosive',
  'fire',
  'gas',
  'electric',
  'melee',
  'crush',
] as const;
export type DamageTypeId = (typeof DAMAGE_TYPES)[number];

/** Mutation ids (GDD 8 table); order is a save contract, append only. */
export const MUTATIONS = [
  'keratinized',
  'fireSkin',
  'pressureProof',
  'filterLung',
  'insulated',
  'mineSense',
  'climber',
  'swarmSense',
] as const;
export type MutationId = (typeof MUTATIONS)[number];

export interface MutationView {
  /** Active mutations in order of appearance. */
  active: { id: MutationId; tick: number }[];
  /** 0..1 pressure per mutation (visible in the HUD only with research "genomeSequencing", GDD 8). */
  pressure: Record<MutationId, number>;
  /** Share of each damage type over the last 3 minutes (0..1). */
  exposure: Record<DamageTypeId, number>;
  maxActive: number;
}

export interface ResearchProjectView {
  id: string;
  /** GDD 6 branches: pathogen, weapons, construction, logistics, recon. */
  branch: 'pathogen' | 'weapons' | 'construction' | 'logistics' | 'recon';
  /** Research points total and duration at current lab output. */
  cost: number;
  durationS: number;
  requires: string[];
  /** Sample family needed (pathogen branch), or null. */
  needsSample: PathogenFamily | null;
  /** 'available' | 'locked' (missing prerequisite or sample) | 'running' | 'done'. */
  state: 'available' | 'locked' | 'running' | 'done';
  progress: number;
}

export interface ResearchView {
  projects: ResearchProjectView[];
  queue: string[];
  /** Pathogen samples by family (GDD 6: from expeditions or special zombies collected by medics). */
  samples: Partial<Record<PathogenFamily, number>>;
  /** Vaccine stage 0 none, 1 analysis, 2 prototype, 3 mass vaccination; efficacy after mutations (0..1). */
  vaccineStage: 0 | 1 | 2 | 3;
  vaccineEfficacy: number;
  vaccinatedShare: number;
}

export interface ExpeditionCardView {
  /** i18n key of the event card text; choices are i18n keys too. */
  key: string;
  choices: string[];
}

export interface ExpeditionView {
  id: number;
  targetId: string;
  regimentId: number;
  /** 0..1 travel/progress; status 'returned' keeps the result for the UI until the next report. */
  progress: number;
  status: 'outbound' | 'event' | 'returning' | 'returned' | 'lost';
  /** 0..1 risk estimate shown before and during the expedition. */
  risk: number;
  card: ExpeditionCardView | null;
  /** Rewards/losses when returned: resource deltas, survivors, samples (i18n-free numbers). */
  result: { resources: Record<string, number>; survivors: number; samples: number; losses: number } | null;
}

/** Expedition targets available before launch (GDD 6: duration 1–4 min with risk display). */
export interface ExpeditionTargetView {
  id: string;
  /** Position on the outskirts overview, normalized 0..1 around the city. */
  x: number;
  y: number;
  durationS: number;
  risk: number;
  cost: Record<string, number>;
  available: boolean;
}

/** Sewer state (GDD 7 Kanalisation): sealed manholes by map.sewer index. */
export interface SewerView {
  sealed: number[];
  /** Manholes currently being sealed (engineers working). */
  sealing: number[];
  /** Manholes with infected sewer traffic in the last minute (larvae, rats) – shown as warning. */
  infested: number[];
}

/** Codex entry ids unlocked during the mission (encounter or research); text lives in i18n codex.<id>. */
export interface CodexView {
  unlocked: string[];
}
