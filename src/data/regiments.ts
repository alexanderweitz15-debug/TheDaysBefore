// Regiments (decision 2026-12-03, ZAR-style garrisons). Composition per level in squads of unit types;
// costs per level in the three resources. Starting values for balancing.
import type { RegimentTypeId, ResourceId, UnitTypeId } from '../core/commands';

export interface RegimentSpec {
  /** Squads per level 1..4 (index 0 = level 1). */
  squads: Partial<Record<UnitTypeId, number>>[];
  /** Cost to buy (level 1) and to upgrade to level 2, 3, 4. */
  cost: Record<ResourceId, number>[];
  /** Can garrison a building (hold inside) or only stand on open ground (mortars, police at corridors). */
  garrison: boolean;
  /** Seek & destroy radius in meters around the post; 0 = whole city (ZAR: roaming officers). */
  huntRadiusM: number;
  /**
   * Engineers: seal open manholes within this radius of the post on their own (one squad walks there; cost and work
   * as SealManhole: SEWER.sealCost, SEWER.sealS). Only while the outbreak uses the sewer.
   */
  sealRadiusM?: number;
}

const c = (money: number, material: number, personnel: number): Record<ResourceId, number> => ({
  money,
  material,
  personnel,
});

export const REGIMENTS: Record<RegimentTypeId, RegimentSpec> = {
  garrison: {
    squads: [{ infantry: 1 }, { infantry: 2 }, { infantry: 3 }, { infantry: 4, mgTeam: 1 }],
    cost: [c(300, 20, 8), c(300, 20, 8), c(350, 30, 8), c(600, 60, 11)],
    garrison: true,
    huntRadiusM: 0,
  },
  machineGuns: {
    squads: [{ mgTeam: 1 }, { mgTeam: 2 }, { mgTeam: 3 }, { mgTeam: 4 }],
    cost: [c(450, 40, 3), c(450, 40, 3), c(500, 50, 3), c(550, 60, 3)],
    garrison: true,
    huntRadiusM: 300,
  },
  snipers: {
    squads: [{ sniperTeam: 1 }, { sniperTeam: 2 }, { sniperTeam: 3 }, { sniperTeam: 4 }],
    cost: [c(400, 10, 2), c(400, 10, 2), c(450, 15, 2), c(500, 20, 2)],
    garrison: true,
    huntRadiusM: 400,
  },
  mortars: {
    squads: [{ mortar: 1 }, { mortar: 2 }, { mortar: 3 }, { mortar: 4 }],
    cost: [c(600, 60, 3), c(600, 60, 3), c(650, 70, 3), c(700, 80, 3)],
    garrison: false,
    huntRadiusM: 0,
  },
  engineers: {
    squads: [{ engineers: 1 }, { engineers: 2 }, { engineers: 2 }, { engineers: 3 }],
    cost: [c(350, 40, 6), c(350, 40, 6), c(200, 30, 0), c(400, 50, 6)],
    garrison: true,
    huntRadiusM: 200,
    sealRadiusM: 200,
  },
  police: {
    squads: [{ riotPolice: 1 }, { riotPolice: 2 }, { riotPolice: 3 }, { riotPolice: 4 }],
    cost: [c(200, 0, 8), c(200, 0, 8), c(250, 0, 8), c(300, 0, 8)],
    garrison: true,
    huntRadiusM: 0,
  },
  medics: {
    squads: [{ medics: 1 }, { medics: 2 }, { medics: 3 }, { medics: 4 }],
    cost: [c(300, 10, 4), c(300, 10, 4), c(350, 15, 4), c(400, 20, 4)],
    garrison: true,
    huntRadiusM: 300,
  },
  flamers: {
    squads: [{ incendiary: 1 }, { incendiary: 2 }, { incendiary: 3 }, { incendiary: 4 }],
    cost: [c(500, 50, 3), c(500, 50, 3), c(550, 60, 3), c(600, 70, 3)],
    garrison: true,
    huntRadiusM: 250,
  },
  cbrn: {
    squads: [{ cbrn: 1 }, { cbrn: 2 }, { cbrn: 3 }, { cbrn: 4 }],
    cost: [c(400, 30, 4), c(400, 30, 4), c(450, 40, 4), c(500, 50, 4)],
    garrison: false,
    huntRadiusM: 300,
  },
};

/** Personnel returned to the pool when a regiment is disbanded (share of the personnel spent). */
export const DISBAND_PERSONNEL_RETURN = 0.75;

/** Regiment behaviour (decision 2026-12-03). Starting values. */
export const REGIMENT_RULES = {
  maxRegiments: 48,
  /** Seek & destroy: hunt check per regiment every this many ticks (staggered by slot). */
  huntCheckTicks: 20,
  /** A hunting squad gets a new goal only if the zombie cluster moved further than this. */
  retargetM: 24,
  /** Squads close in to this share of their weapon range. */
  engageRangeShare: 0.7,
  /** In range of a cluster but without a target (no line of sight): walk up to this distance of it. */
  closeInM: 4,
  /** Hunting squads (seek & destroy, out of their post) move this much faster than their walking speed. */
  huntSpeedFactor: 1.5,
  /** Open-ground posts: squads stand on a ring of this radius around the spot (one squad: on the spot). */
  spotRingM: 6,
} as const;
