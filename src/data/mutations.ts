// Mutating horde (GDD 8 Mutierende Horde). Values from the GDD table.
import type { DamageTypeId, MutationId } from '../core/types/research';

export const MUTATION_RULES = {
  /** Measured every 30 s game time over the last 3 minutes (GDD 8). */
  evaluateEveryS: 30,
  windowS: 180,
  /** A damage type above this share builds pressure. */
  shareThreshold: 0.4,
  /** Pressure gain per evaluation at full dominance (share 1); full pressure = 1. */
  pressurePerEvaluation: 0.12,
  /** On full pressure: new zombies and this share of existing ones carry the mutation. */
  existingShare: 0.25,
  maxActive: { easy: 3, normal: 3, hard: 4, nightmare: 5 },
  /** Each active mutation lowers vaccine efficacy by 15 percentage points. */
  vaccinePenalty: 0.15,
} as const;

export interface MutationSpec {
  /** Trigger: damage type share, or a special counter (mine kills, sniper kills, wall contact). */
  trigger: DamageTypeId | 'mineKills' | 'wallContact' | 'sniperKills';
  /** Damage multipliers taken per type (< 1 resistant, > 1 weaker). */
  damageTaken: Partial<Record<DamageTypeId | 'emp', number>>;
  speedFactor?: number;
  hpFactor?: number;
  gasImmune?: boolean;
  avoidsMines?: boolean;
  climbShare?: number;
  /** Specials move inside the mass (swarm sense) – drawback: clumping, good for area weapons. */
  coverSpecials?: boolean;
}

export const MUTATION_SPECS: Record<MutationId, MutationSpec> = {
  keratinized: { trigger: 'smallArms', damageTaken: { smallArms: 0.75, fire: 1.2 } },
  fireSkin: { trigger: 'fire', damageTaken: { fire: 0.7, explosive: 1.15 } },
  pressureProof: { trigger: 'explosive', damageTaken: { explosive: 0.75 }, speedFactor: 0.9 },
  filterLung: { trigger: 'gas', damageTaken: { smallArms: 1.2 }, gasImmune: true },
  insulated: { trigger: 'electric', damageTaken: { electric: 0.5, emp: 0.5 }, hpFactor: 0.85 },
  mineSense: { trigger: 'mineKills', damageTaken: {}, avoidsMines: true },
  climber: { trigger: 'wallContact', damageTaken: {}, climbShare: 0.1, hpFactor: 0.8 },
  swarmSense: { trigger: 'sniperKills', damageTaken: {}, coverSpecials: true },
};
