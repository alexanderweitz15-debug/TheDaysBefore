// Expeditions into the outskirts (GDD 6 Expeditionen). Target ids are the UI contract; texts in i18n
// expedition.<id> and card.<id> / card.<id>.<choice>. Values are starting values.
import type { ResourceId } from '../core/commands';

export interface ExpeditionTarget {
  /** Position on the outskirts overview, normalized 0..1 (the city fills the middle). */
  x: number;
  y: number;
  durationS: number;
  /** Base risk 0..1 for a standard team (riskReferenceMembers soldiers) before the outbreak. */
  risk: number;
  resources: Partial<Record<ResourceId, number>>;
  survivors: number;
  samples: number;
  /** Possible event cards (one is drawn with cardChance). */
  cards: readonly string[];
}

export const EXPEDITION_TARGETS: Record<string, ExpeditionTarget> = {
  village: {
    x: 0.12,
    y: 0.2,
    durationS: 90,
    risk: 0.15,
    resources: { money: 300 },
    survivors: 25,
    samples: 0,
    cards: ['churchSurvivors', 'roadblock'],
  },
  militaryDepot: {
    x: 0.85,
    y: 0.15,
    durationS: 180,
    risk: 0.35,
    resources: { material: 450 },
    survivors: 5,
    samples: 0,
    cards: ['lockedArmory', 'roadblock'],
  },
  researchStation: {
    x: 0.9,
    y: 0.7,
    durationS: 150,
    risk: 0.3,
    resources: { money: 90 },
    survivors: 6,
    samples: 2,
    cards: ['labRecords', 'infectedScientist'],
  },
  crashSite: {
    x: 0.3,
    y: 0.9,
    durationS: 120,
    risk: 0.4,
    resources: { material: 150, money: 40 },
    survivors: 3,
    samples: 1,
    cards: ['wreckFire', 'infectedScientist'],
  },
  refinery: {
    x: 0.05,
    y: 0.6,
    durationS: 150,
    risk: 0.25,
    resources: { material: 300 },
    survivors: 8,
    samples: 0,
    cards: ['wreckFire', 'roadblock'],
  },
  farm: {
    x: 0.55,
    y: 0.05,
    durationS: 60,
    risk: 0.1,
    resources: { money: 400 },
    survivors: 10,
    samples: 0,
    cards: ['churchSurvivors'],
  },
  radioTower: {
    x: 0.65,
    y: 0.95,
    durationS: 120,
    risk: 0.2,
    resources: { material: 60 },
    survivors: 2,
    samples: 0,
    cards: ['radioContact', 'roadblock'],
  },
};

export const EXPEDITION_IDS = Object.keys(EXPEDITION_TARGETS);

/** Effects of an event card choice (applied on return). */
export interface CardChoice {
  /** Multiplies resources and samples of the target. */
  rewardFactor?: number;
  survivors?: number;
  samples?: number;
  /** Added to the risk (may be negative). */
  risk?: number;
  /** Added to the remaining duration. */
  durationS?: number;
  resources?: Partial<Record<ResourceId, number>>;
}

/** Event cards: choices in i18n card.<id>.<index>; choice 0 is the default after cardTimeoutS. */
export const EXPEDITION_CARDS: Record<string, readonly CardChoice[]> = {
  // "30 survivors in a church, room for 20. Risk a second trip?"
  churchSurvivors: [{ survivors: 20 }, { survivors: 30, risk: 0.15, durationS: 40 }],
  roadblock: [{ durationS: 40 }, { risk: 0.15 }],
  lockedArmory: [{ rewardFactor: 0.6 }, { rewardFactor: 1.5, risk: 0.2, durationS: 30 }],
  labRecords: [{}, { samples: 1, risk: 0.1, durationS: 20 }],
  infectedScientist: [{ risk: 0.05 }, { samples: 1, survivors: 1, risk: 0.25 }],
  wreckFire: [{ rewardFactor: 0.5 }, { risk: 0.2 }],
  radioContact: [{}, { survivors: 15, durationS: 60, risk: 0.1 }],
};

export const EXPEDITION_RULES = {
  maxActive: 2,
  maxSquads: 6,
  /** Before the outbreak: fuel per squad. After it only by helicopter (GDD 6: expensive, faster, riskier). */
  costPerSquad: { material: 15 } as Partial<Record<ResourceId, number>>,
  heliCost: { money: 1200, material: 80 } as Partial<Record<ResourceId, number>>,
  heliDurationFactor: 0.6,
  heliRiskFactor: 1.5,
  /** Risk scales with team size: risk x clamp(riskReferenceMembers / members, minTeamFactor, maxTeamFactor). */
  riskReferenceMembers: 8,
  minTeamFactor: 0.5,
  maxTeamFactor: 2,
  maxRisk: 0.95,
  /** Event card drawn at this progress with this chance; unanswered cards take choice 0 after cardTimeoutS. */
  cardAt: 0.5,
  cardChance: 0.7,
  cardTimeoutS: 45,
  /** On return: each member is lost with risk x memberLossPerRisk; the whole team with risk x wipePerRisk. */
  memberLossPerRisk: 0.4,
  wipePerRisk: 0.15,
  /** Infected brought in: each returning squad has one infected member with risk x infectedPerRisk. */
  infectedPerRisk: 0.5,
  /** Noise before the outbreak: the countdown shrinks by risk x noiseOutbreakS. */
  noiseOutbreakS: 60,
  /** Returned or lost expeditions stay in the view this long. */
  reportS: 60,
} as const;
