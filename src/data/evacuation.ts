// Evacuation routes, transports and sector rules (GDD 10). Starting values from the GDD tables.
import type { EvacRouteKind } from '../core/types/sectors';

export const EVAC_ROUTES: Record<
  EvacRouteKind,
  { capacity: number; intervalS: number; minEra: 'ww' | 'coldWar' | 'present' }
> = {
  rail: { capacity: 400, intervalS: 180, minEra: 'ww' },
  road: { capacity: 40, intervalS: 20, minEra: 'ww' },
  harbor: { capacity: 600, intervalS: 240, minEra: 'ww' },
  helicopter: { capacity: 20, intervalS: 90, minEra: 'coldWar' },
  airport: { capacity: 150, intervalS: 300, minEra: 'present' },
};

export const SECTOR_RULES = {
  /** Zombies per 1,000 m² above which a sector counts as threatened / contested / overrun. */
  threatenedDensity: 0.5,
  contestedDensity: 2,
  overrunDensity: 6,
  /** Abandon: storage evacuation time and one-time morale loss (GDD 10). */
  abandonClearS: 60,
  abandonMorale: -10,
  /** Counterattack: a cleared sector can be retaken, morale +5. */
  reclaimMorale: 5,
  /** Without a backup HQ the chain of command collapses when the HQ falls. */
  backupHqRequired: true,
} as const;

export const RADIO = {
  hqRangeM: 600,
  mastRangeM: 400,
  vehicleRangeM: 250,
  fieldPhoneRangeM: 150,
  /** Orders outside coverage go by runner: delay per 100 m (GDD 7 Melder). */
  runnerDelayPer100mS: 12,
  /** Sector without radio: morale and panic drift per minute. */
  noRadioMoralePerMin: -1,
  noRadioPanicFactor: 1.3,
} as const;

export const RECONQUEST = {
  /** Start: share of sectors already overrun (only the inner core is held). */
  startOverrunRings: ['outer', 'middle'] as const,
  /** A sector counts as reclaimed when its zombie count stays below this for holdS seconds. */
  clearedMaxZombies: 10,
  clearedHoldS: 30,
  /** Rewards per reclaimed sector (scaled by sector economyShare). */
  reward: { money: 1500, material: 300, personnel: 20, civilians: 200 },
} as const;
