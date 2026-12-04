// Zombie types 5–15 and 18 (GDD 8 Die 18 Typen). Speed m/s, HP relative to a 100 HP soldier.
// Viral types 1–4 stay in viral-types.ts. Attack values and radii are assumptions.
import type { ZombieType } from '../../core/types/zones';
import type { ZombieTypeSpec } from './viral-types';

export interface SpecialTypeSpec extends ZombieTypeSpec {
  /** Armor only against small arms (GDD 8: Panzerhaut 60 % gegen Kleinkaliber). */
  smallArmsArmor?: number;
  /** Ranged attack (acid spitter): meters and armor reduction per hit on structures/vehicles. */
  rangedM?: number;
  armorCorrosion?: number;
  /** Death effect: toxic cloud radius (bloater), parasite jump radius (host). */
  deathCloudM?: number;
  jumpRadiusM?: number;
  /** Emits spores every n seconds within radius (spore carrier, fruiting body). */
  sporeIntervalS?: number;
  sporeRadiusM?: number;
  /** Mycelium: becomes a nest after n seconds standing; carpet slows by factor. */
  nestAfterS?: number;
  myceliumSlow?: number;
  /** Swarm: number of members represented by one agent (larva swarm). */
  swarmSize?: number;
  /** Regeneration HP per second. */
  regenPerS?: number;
  /** Aura radius in meters (puppeteer: zombies avoid mines and target weak points). */
  auraM?: number;
  /** Uses sewers (larva, rats), flies over walls (crows), immune to gas, light-averse. */
  usesSewer?: boolean;
  fliesOverWalls?: boolean;
  gasImmune?: boolean;
  lightAverse?: boolean;
  /** Nearly invisible in thermal view (GDD 5, 8). */
  thermalCold?: boolean;
  /** Leaves contaminated ground (plague host). */
  contaminates?: boolean;
}

const base = { attackDamage: 12, attacksPerS: 1, noiseWeight: 1, radiusM: 0.35 } as const;

export const SPECIAL_TYPES: Partial<Record<ZombieType, SpecialTypeSpec>> = {
  bloater: { ...base, speedMps: 0.8, hp: 200, armor: 0, radiusM: 0.5, deathCloudM: 6 },
  acidSpitter: { ...base, speedMps: 1.0, hp: 120, armor: 0, rangedM: 15, armorCorrosion: 0.05 },
  plagueHost: { ...base, speedMps: 0.7, hp: 150, armor: 0, contaminates: true },
  sporeCarrier: {
    ...base,
    speedMps: 0.8,
    hp: 140,
    armor: 0.1,
    noiseWeight: 0.2,
    // Spongy fungal tissue: bullets pass through (counter balance, flamers best against fungal).
    smallArmsArmor: 0.6,
    sporeIntervalS: 8,
    sporeRadiusM: 10,
    thermalCold: true,
  },
  myceliumGrower: {
    ...base,
    speedMps: 0.6,
    hp: 300,
    armor: 0.2,
    smallArmsArmor: 0.6,
    nestAfterS: 30,
    myceliumSlow: 0.5,
    thermalCold: true,
  },
  fruitingBody: {
    ...base,
    speedMps: 0,
    hp: 800,
    armor: 0.4,
    attackDamage: 0,
    sporeIntervalS: 30,
    sporeRadiusM: 40,
    radiusM: 1.5,
    thermalCold: true,
  },
  host: { ...base, speedMps: 1.3, hp: 90, armor: 0, jumpRadiusM: 3 },
  larvaSwarm: { ...base, speedMps: 3.5, hp: 300, armor: 0, swarmSize: 20, usesSewer: true, radiusM: 0.8 },
  puppeteer: { ...base, speedMps: 1.5, hp: 250, armor: 0.1, auraM: 60, lightAverse: true },
  gasWraith: { ...base, speedMps: 3.0, hp: 70, armor: 0, gasImmune: true },
  armorSkin: { ...base, speedMps: 0.8, hp: 400, armor: 0, smallArmsArmor: 0.6, radiusM: 0.45 },
  rat: { ...base, speedMps: 2, hp: 20, armor: 0, attackDamage: 4, usesSewer: true, radiusM: 0.2 },
  // GDD 8 type 18: animals 2 to 8 m/s. Dogs are "very fast" but stay near a running human (5 m/s) and the
  // sprinter (4.5 m/s) instead of outrunning everything at the 8 m/s top of the range.
  dog: { ...base, speedMps: 6, hp: 40, armor: 0, attackDamage: 10, radiusM: 0.3 },
  crow: { ...base, speedMps: 6, hp: 20, armor: 0, attackDamage: 3, fliesOverWalls: true, radiusM: 0.2 },
};

/** Infected animals per outbreak and family (GDD 8 type 18: carry the family's pathogen). */
export const ANIMALS = {
  /**
   * Released releaseAfterS after the outbreak around its site; per family the animal mix. GDD 8 type 18 gives
   * animals as one of 18 types and only parasitic spreads through them (GDD 7): a handful of carriers that show up
   * once the pathogen has reached the animals, not a pack that is the outbreak itself (M5d: 30 dogs at once
   * turned every viral outbreak town-wide within a minute).
   */
  perOutbreak: 6,
  releaseAfterS: 120,
  /** Spawn radius around patient zero (meters). */
  spreadM: 60,
  mix: {
    viral: { dog: 1 },
    bacterial: { rat: 1 },
    fungal: { crow: 1 },
    parasitic: { rat: 0.6, crow: 0.4 },
    chemical: { dog: 1 },
  },
} as const;

/** Behaviour values of the special types (GDD 8), assumptions where the GDD gives none. */
export const SPECIAL_BEHAVIOUR = {
  /** Acid spit: damage per hit on squads in range, on structures; corrosion caps at maxCorrosion armor loss. */
  acidDamage: 10,
  acidStructureDamage: 20,
  maxCorrosion: 0.6,
  /** Puppeteer: flees from squads within sight; walls under its aura take this pressure factor (weak points). */
  puppeteerWeakPointFactor: 1.5,
  /** Special types snipers do not prefer (a precision shot kills only one larva of a swarm). */
  sniperSkips: ['larvaSwarm'],
  /** Types that drop a pathogen sample on death (GDD 6: special zombies, collected by medics). */
  sampleTypes: [
    'screamer',
    'colossus',
    'patientZero',
    'bloater',
    'acidSpitter',
    'plagueHost',
    'sporeCarrier',
    'myceliumGrower',
    'fruitingBody',
    'larvaSwarm',
    'puppeteer',
    'gasWraith',
    'armorSkin',
  ],
} as const;
