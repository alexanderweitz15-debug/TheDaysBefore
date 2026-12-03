// In-mission research (GDD 6 Forschung in der Mission), vaccine, samples and codex ids (GDD 15 Kodex).
// Costs in research points (resource 'research'); texts in i18n research.<id>. Values are starting values.
import type { PathogenFamily } from '../core/commands';
import type { DamageTypeId } from '../core/types/research';
import { CODEX_ENTRIES } from './codex';

export type ResearchBranch = 'pathogen' | 'weapons' | 'construction' | 'logistics' | 'recon';

export type ResearchEffect =
  /** Reveals the family's weaknesses (codex weakness.<family>). */
  | { kind: 'analysis' }
  /** Shows the mutation pressure in the HUD (GDD 8). */
  | { kind: 'genome' }
  | { kind: 'vaccine'; stage: 1 | 2 | 3 }
  /** Multiplies the infection chance (contact and environment). */
  | { kind: 'infectFactor'; factor: number }
  /** Multiplies the damage of one damage type against zombies. */
  | { kind: 'damage'; damageType: DamageTypeId; factor: number }
  /** Structures ignore acid corrosion. */
  | { kind: 'acidProof' }
  /** HP of newly built walls, barricades and gates. */
  | { kind: 'structureHp'; factor: number }
  | { kind: 'depotRadius'; factor: number }
  | { kind: 'resupply'; factor: number }
  /** Spotting radius of squads for indirect fire (drones). */
  | { kind: 'spotRadius'; factor: number };

export interface ResearchProject {
  branch: ResearchBranch;
  cost: number;
  /** Pathogen samples of the running family consumed at the start. */
  samples: number;
  requires: readonly string[];
  /** Offered only against these families (all if absent). */
  families?: readonly PathogenFamily[];
  effect: ResearchEffect;
}

/** Order is the view order. */
export const RESEARCH: Record<string, ResearchProject> = {
  pathogenAnalysis: { branch: 'pathogen', cost: 30, samples: 1, requires: [], effect: { kind: 'analysis' } },
  genomeSequencing: {
    branch: 'pathogen',
    cost: 40,
    samples: 1,
    requires: ['pathogenAnalysis'],
    effect: { kind: 'genome' },
  },
  antibiotics: {
    branch: 'pathogen',
    cost: 50,
    samples: 1,
    requires: ['pathogenAnalysis'],
    families: ['bacterial'],
    effect: { kind: 'infectFactor', factor: 0.5 },
  },
  vaccineAnalysis: {
    branch: 'pathogen',
    cost: 40,
    samples: 1,
    requires: ['pathogenAnalysis'],
    effect: { kind: 'vaccine', stage: 1 },
  },
  vaccinePrototype: {
    branch: 'pathogen',
    cost: 60,
    samples: 2,
    requires: ['vaccineAnalysis'],
    effect: { kind: 'vaccine', stage: 2 },
  },
  massVaccination: {
    branch: 'pathogen',
    cost: 90,
    samples: 0,
    requires: ['vaccinePrototype'],
    effect: { kind: 'vaccine', stage: 3 },
  },
  incendiaryAmmo: {
    branch: 'weapons',
    cost: 30,
    samples: 0,
    requires: [],
    effect: { kind: 'damage', damageType: 'fire', factor: 1.25 },
  },
  hollowPoint: {
    branch: 'weapons',
    cost: 30,
    samples: 0,
    requires: [],
    effect: { kind: 'damage', damageType: 'smallArms', factor: 1.2 },
  },
  fragmentation: {
    branch: 'weapons',
    cost: 40,
    samples: 0,
    requires: [],
    effect: { kind: 'damage', damageType: 'explosive', factor: 1.2 },
  },
  acidProofArmor: {
    branch: 'weapons',
    cost: 35,
    samples: 0,
    requires: [],
    families: ['bacterial'],
    effect: { kind: 'acidProof' },
  },
  reinforcedWalls: {
    branch: 'construction',
    cost: 35,
    samples: 0,
    requires: [],
    effect: { kind: 'structureHp', factor: 1.3 },
  },
  forwardDepots: {
    branch: 'logistics',
    cost: 25,
    samples: 0,
    requires: [],
    effect: { kind: 'depotRadius', factor: 1.5 },
  },
  fastResupply: {
    branch: 'logistics',
    cost: 30,
    samples: 0,
    requires: ['forwardDepots'],
    effect: { kind: 'resupply', factor: 1.5 },
  },
  drones: {
    branch: 'recon',
    cost: 40,
    samples: 0,
    requires: [],
    effect: { kind: 'spotRadius', factor: 1.5 },
  },
};

export const RESEARCH_IDS = Object.keys(RESEARCH);

/** Vaccine (GDD 6): efficacy before mutations, vaccination pace and medicine per percentage point. */
export const VACCINE = {
  baseEfficacy: 0.9,
  /** Mass vaccination: share of the population per minute, up to maxShare. */
  sharePerMin: 0.1,
  maxShare: 0.8,
  medicinePerPct: 2,
} as const;

/** Pathogen samples (GDD 6): dropped by special zombies, collected by medics before they spoil. */
export const SAMPLES = {
  capacity: 64,
  spoilS: 180,
} as const;

/** Codex entries the simulation unlocks (ids from data/codex.ts; the save stores indices into this list). */
export const CODEX_IDS: readonly string[] = CODEX_ENTRIES.map((e) => e.id);
