// Codex structure (GDD 15 Kodex): entry ids and rubrics. Texts live in i18n codex.<id>.title / codex.<id>.
// Ids are the contract with the simulation: MissionView.codex.unlocked lists them. Pathogens use the family id,
// zombies the ZOMBIE_TYPES id, units the UnitTypeId, mutations the MutationId.
import type { PathogenFamily, UnitTypeId } from '../core/commands';
import type { MutationId } from '../core/types/research';
import type { ZombieType } from '../core/types/zones';

export const CODEX_RUBRICS = ['pathogens', 'zombies', 'units', 'mutations', 'mechanics'] as const;
export type CodexRubric = (typeof CODEX_RUBRICS)[number];

export const CODEX_PATHOGENS = [
  'viral',
  'bacterial',
  'fungal',
  'parasitic',
  'chemical',
] as const satisfies readonly PathogenFamily[];
export const CODEX_ZOMBIES = [
  'walker',
  'sprinter',
  'screamer',
  'colossus',
  'patientZero',
  'bloater',
  'acidSpitter',
  'plagueHost',
  'sporeCarrier',
  'myceliumGrower',
  'fruitingBody',
  'host',
  'larvaSwarm',
  'puppeteer',
  'gasWraith',
  'armorSkin',
  'rat',
  'dog',
  'crow',
] as const satisfies readonly ZombieType[];
export const CODEX_UNITS = [
  'infantry',
  'militia',
  'mgTeam',
  'sniperTeam',
  'mortar',
  'engineers',
  'riotPolice',
  'medics',
  'incendiary',
  'cbrn',
] as const satisfies readonly UnitTypeId[];
export const CODEX_MUTATIONS = [
  'keratinized',
  'fireSkin',
  'pressureProof',
  'filterLung',
  'insulated',
  'mineSense',
  'climber',
  'swarmSense',
] as const satisfies readonly MutationId[];
export const CODEX_MECHANICS = [
  'regiments',
  'regimentOrders',
  'resources',
  'supply',
  'walls',
  'infection',
  'outbreak',
  'mutationSystem',
  'research',
  'vaccine',
  'expeditions',
  'sewer',
  'spores',
  'gas',
  'contamination',
] as const;

export type CodexId =
  | (typeof CODEX_PATHOGENS)[number]
  | (typeof CODEX_ZOMBIES)[number]
  | (typeof CODEX_UNITS)[number]
  | (typeof CODEX_MUTATIONS)[number]
  | (typeof CODEX_MECHANICS)[number];

export interface CodexEntry {
  id: CodexId;
  rubric: CodexRubric;
}

export const CODEX_ENTRIES: readonly CodexEntry[] = [
  ...CODEX_PATHOGENS.map((id) => ({ id, rubric: 'pathogens' as const })),
  ...CODEX_ZOMBIES.map((id) => ({ id, rubric: 'zombies' as const })),
  ...CODEX_UNITS.map((id) => ({ id, rubric: 'units' as const })),
  ...CODEX_MUTATIONS.map((id) => ({ id, rubric: 'mutations' as const })),
  ...CODEX_MECHANICS.map((id) => ({ id, rubric: 'mechanics' as const })),
];

/** Entries that are known from the start of every mission (basics and the own forces). */
export const CODEX_ALWAYS_OPEN: readonly CodexId[] = [
  'infection',
  'outbreak',
  'infantry',
  'militia',
  'engineers',
  'medics',
  'regiments',
  'regimentOrders',
  'resources',
  'supply',
];
