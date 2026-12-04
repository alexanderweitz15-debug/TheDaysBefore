// All pathogen families (GDD 8 Erregerfamilien). Viral keeps its values in viral.ts (balanced in M2);
// the others are GDD starting values. Turn tables except viral are assumptions (GDD gives only the viral one).
import type { PathogenFamily } from '../../core/commands';
import type { ZombieType } from '../../core/types/zones';
import { VIRAL } from './viral';

export type EnvironmentRoute = 'none' | 'water' | 'spores' | 'animals' | 'sewer' | 'gas' | 'nanoswarm';

export interface FamilySpec {
  infectChance: number;
  incubationMinS: number;
  incubationMaxS: number;
  corpseRiseChance: number;
  corpseRiseDelayS: number;
  /** Fungal: corpses become fruiting bodies instead of rising. */
  corpseBecomes: 'zombie' | 'fruitingBody' | 'none';
  /**
   * Chance that the corpse of a killed zombie rises again after corpseRiseDelayS (fungal: fruiting bodies grow from
   * corpses, GDD 8). Burning the corpse (incendiary) prevents it. Default 0.
   */
  killedCorpseRiseChance?: number;
  routes: EnvironmentRoute[];
  /** Weights per zombie type for turning humans (GDD 8 Zusammensetzung der Horde). */
  turnWeights: Partial<Record<ZombieType, number>>;
  /** Eras where the family appears (GDD 8 table); checked by scenarios. */
  eras: ('ww' | 'coldWar' | 'present' | 'nearFuture')[];
  /**
   * Damage multipliers by damage type for all zombies of the family (counters, GDD 8 Konter; > 1 weak, < 1 resistant).
   * Balanced with the counter comparison (src/sim/combat/counter-scenario.ts, DECISIONS Konter-Ziele).
   */
  weakness: Partial<Record<'smallArms' | 'heavyArms' | 'explosive' | 'fire' | 'gas' | 'electric', number>>;
  /** Render/overlay color key in palette (GDD 5 Farblogik). */
  colorKey: PathogenFamily;
}

export const FAMILIES: Record<Exclude<PathogenFamily, 'nanotech'>, FamilySpec> = {
  viral: {
    infectChance: VIRAL.infectChance,
    incubationMinS: VIRAL.incubationMinS,
    incubationMaxS: VIRAL.incubationMaxS,
    corpseRiseChance: VIRAL.corpseRiseChance,
    corpseRiseDelayS: VIRAL.corpseRiseDelayS,
    corpseBecomes: 'zombie',
    routes: ['none'],
    turnWeights: VIRAL.turnWeights,
    eras: ['ww', 'coldWar', 'present', 'nearFuture'],
    weakness: { smallArms: 1.2, fire: 0.4, explosive: 0.35, gas: 0.4 },
    colorKey: 'viral',
  },
  bacterial: {
    infectChance: 0.25,
    incubationMinS: 120,
    incubationMaxS: 240,
    corpseRiseChance: 0,
    corpseRiseDelayS: 0,
    corpseBecomes: 'none',
    routes: ['water'],
    turnWeights: { walker: 0.7, bloater: 0.15, acidSpitter: 0.1, plagueHost: 0.05 },
    eras: ['ww', 'coldWar', 'present', 'nearFuture'],
    weakness: { gas: 6, fire: 1, explosive: 0.2, smallArms: 0.32, heavyArms: 0.4 },
    colorKey: 'bacterial',
  },
  fungal: {
    infectChance: 0.15,
    incubationMinS: 180,
    incubationMaxS: 360,
    corpseRiseChance: 0.5,
    corpseRiseDelayS: 180,
    corpseBecomes: 'fruitingBody',
    killedCorpseRiseChance: 0.8,
    routes: ['spores'],
    turnWeights: { walker: 0.6, sporeCarrier: 0.3, myceliumGrower: 0.1 },
    eras: ['coldWar', 'present', 'nearFuture'],
    weakness: { fire: 3, explosive: 0.25, gas: 0.3 },
    colorKey: 'fungal',
  },
  parasitic: {
    infectChance: 0.6,
    incubationMinS: 20,
    incubationMaxS: 40,
    corpseRiseChance: 0,
    corpseRiseDelayS: 0,
    corpseBecomes: 'none',
    routes: ['animals', 'sewer'],
    turnWeights: { host: 0.8, larvaSwarm: 0.08, puppeteer: 0.12 },
    eras: ['ww', 'coldWar', 'present', 'nearFuture'],
    weakness: { smallArms: 0.4, heavyArms: 1.5, explosive: 0.4, fire: 0.6, gas: 0.3 },
    colorKey: 'parasitic',
  },
  chemical: {
    infectChance: 0.2,
    incubationMinS: 60,
    incubationMaxS: 120,
    corpseRiseChance: 0.2,
    corpseRiseDelayS: 90,
    corpseBecomes: 'zombie',
    routes: ['gas'],
    turnWeights: { walker: 0.65, armorSkin: 0.25, gasWraith: 0.1 },
    eras: ['ww', 'coldWar'],
    weakness: { explosive: 3.75, fire: 0.26, gas: 0.24, smallArms: 0.4, heavyArms: 0.4 },
    colorKey: 'chemical',
  },
};

/** Family index order (= PathogenFamily union order); corpses and saves store the index. */
export const FAMILY_ORDER = ['viral', 'bacterial', 'fungal', 'parasitic', 'chemical', 'nanotech'] as const;

/**
 * Environment routes (GDD 7 Infektion, GDD 8 Umweltweg). Hazard layers live on an 8 m grid with levels 0..255;
 * infectPerS is the chance per second at full level for a healthy human standing in the cell. No wind before M7.
 */
export const ENVIRONMENT = {
  cellM: 8,
  /** Hazard decay, exposure and emitters run once per second (exposure staggered over slots). */
  spores: { decayPerS: 2, infectPerS: 0.04 },
  gas: { decayPerS: 5, infectPerS: 0.03, dpsAtFull: 6 },
  /** Contaminated ground left by plague hosts (bacterial). */
  ground: { decayPerS: 0.4, infectPerS: 0.015, perHostPerS: 40, radiusM: 4 },
  /** Mycelium carpet around nests: slows humans by `slow` and infects. */
  mycelium: { growPerS: 25, radiusM: 12, decayPerS: 1, infectPerS: 0.03, slow: 0.5 },
  /** Contaminated water (bacterial): plague hosts at the river or the waterworks raise the level 0..1. */
  water: {
    perContactPerS: 0.03,
    decayPerS: 0.002,
    /** Chance per second and healthy civilian at level 1 (drinking water). */
    infectPerS: 0.0004,
    /** A squad within this radius of the waterworks secures it (no contamination through the plant). */
    secureRadiusM: 30,
  },
  /** Bloater death: toxic cloud level on the gas layer within deathCloudM. */
  bloaterCloud: 230,
  /** Chemical: the outbreak site leaks gas clouds for durationS. */
  chemicalLeak: { radiusM: 30, amount: 140, everyS: 10, durationS: 300 },
  /** Chemical: a human turning inside gas of at least this level becomes a gas wraith with this chance. */
  wraithGasLevel: 60,
  wraithChance: 0.5,
  /** Spore burst level per emitter type (radius and interval in SPECIAL_TYPES). */
  sporeAmount: { sporeCarrier: 120, fruitingBody: 170 },
  /** Mycelium nests grow a fruiting body every fruitEveryS (at most maxFruits per nest). */
  nest: { fruitEveryS: 90, maxFruits: 2 },
  /** Fire on a hazard cell (incendiary hits) removes this much of spores, mycelium and ground. */
  burnClear: 255,
} as const;

/** Sewer (GDD 7, GDD 8 parasitic): travel of sewer users, spawns from infected manholes, sealing. */
export const SEWER = {
  /** Sewer users enter a manhole within this radius when they have no target. */
  entryRadiusM: 6,
  hopCooldownS: 30,
  /** Hops along unsealed tunnels per trip; exit at the manhole with the most humans around. */
  maxHops: 4,
  /** Parasitic: every infected unsealed manhole spawns at this interval with this chance. */
  spawnEveryS: 20,
  spawnChance: 0.5,
  spawnMix: { rat: 0.7, larvaSwarm: 0.3 },
  /** Infection spreads to each unsealed neighbor manhole with this chance per spawn interval. */
  spreadChance: 0.25,
  /** Sealing: engineers within sealRadiusM work sealS seconds; cost paid on the command. */
  sealS: 20,
  sealRadiusM: 40,
  sealCost: { budget: 150, material: 20 },
  /** SewerView.infested: a manhole counts as infested this long after infected traffic (trip or spawn). */
  infestedWindowS: 60,
} as const;
