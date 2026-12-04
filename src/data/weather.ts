// Weather and time of day (GDD 7 table, GDD 5 Atmosphäre). Starting values from the GDD.
import type { Season, WeatherKind } from '../core/types/environment';

export interface WeatherEffect {
  /** Multipliers; 1 = no effect. */
  sight?: number;
  /** Sniper range on top of sight (fog: snipers barely effective). */
  sniper?: number;
  fireSpread?: number;
  sporeRange?: number;
  sporeEmission?: number;
  waterSpread?: number;
  bacterialSpread?: number;
  /** Speed factor for viral and bacterial zombies (cold). */
  zombieSpeedViralBacterial?: number;
  radioRange?: number;
  fuelUse?: number;
  foodUse?: number;
  powerUse?: number;
  airSupportAccuracy?: number;
  /** Morale change per minute (heat). */
  moralePerMin?: number;
  /** Random power cuts per game hour and lightning fires per game hour (thunderstorm). */
  powerCutsPerHour?: number;
  lightningFiresPerHour?: number;
}

export const WEATHER_EFFECTS: Record<WeatherKind, WeatherEffect> = {
  clear: {},
  rain: { sporeRange: 1.5, waterSpread: 1.3, sight: 0.8, fireSpread: 0.5 },
  fog: { sight: 0.5, sniper: 0.3 },
  snow: { zombieSpeedViralBacterial: 0.85, sporeEmission: 0, foodUse: 1.2, powerUse: 1.2 },
  storm: { airSupportAccuracy: 0.6, fireSpread: 1.5 },
  heat: { bacterialSpread: 1.3, sporeEmission: 0.7, fuelUse: 1.2, moralePerMin: -0.3 },
  thunderstorm: { radioRange: 0.6, powerCutsPerHour: 2, lightningFiresPerHour: 1 },
};

export const DAY_NIGHT = {
  /** Game day length at 1x in minutes (GDD 5: 16, adjustable 8–32). */
  dayLengthMin: 16,
  /** Day phase at mission start when the scenario sets none (0 = midnight, 0.5 = noon). */
  startDayPhase: 0.3,
  /** Twilight band on the sun height -1..1: daylight blends from 0 to 1 between -twilight and +twilight. */
  twilight: 0.2,
  /** Night bonuses (GDD 7): sprinters and hunters +20 % speed, fungi emit spores at night. */
  nightSpeedBonus: { sprinter: 0.2, dog: 0.2 },
  /** Spore emission factor at full night (GDD 7: Pilze stoßen nachts Sporen aus). */
  nightSporeEmission: 1.5,
  /** Daylight penalty for light-averse parasitic types (GDD 7: -20 %). */
  dayLightAverseSpeed: 0.8,
  /** Sight without light at night, relative to day. */
  nightSightNoLight: 0.4,
  streetLightRadiusM: 18,
  /** Street lights every n meters along roads; light level 0..255 at the lamp. */
  streetLightSpacingM: 40,
  streetLight: 200,
  /** Lit windows of every building while the grid is up (level on the building cells). */
  buildingLight: 90,
  /** Fires and muzzle flashes light their surroundings (radius, level at the source). */
  fireLightRadiusM: 32,
  fireLight: 230,
  muzzleLightRadiusM: 12,
  muzzleLight: 170,
  /** The grid is up while the power coverage is at least this (missions; free mode always powered). */
  gridMinCoverage: 0.5,
  /** A thunderstorm power cut lasts this long (seconds). */
  powerCutS: 8,
} as const;

/** Weather probabilities per season (GDD 7: season decides). */
export const SEASON_WEATHER: Record<Season, Partial<Record<WeatherKind, number>>> = {
  spring: { clear: 0.45, rain: 0.35, fog: 0.15, thunderstorm: 0.05 },
  summer: { clear: 0.5, heat: 0.25, thunderstorm: 0.15, storm: 0.1 },
  autumn: { clear: 0.3, rain: 0.35, fog: 0.25, storm: 0.1 },
  winter: { clear: 0.35, snow: 0.4, fog: 0.2, storm: 0.05 },
};

export const WEATHER_CHANGE = {
  /** Season when the scenario sets none. */
  defaultSeason: 'spring' as Season,
  /**
   * Weather duration in game minutes: uniform between min and 2 x mean - min (one game hour is 40 s at the
   * default day length, so 180 game minutes are 2 real minutes).
   */
  meanDurationMin: 180,
  minDurationMin: 60,
  /** Intensity 0..1 of a weather spell is drawn between this and 1 (render; effects use the table values). */
  intensityMin: 0.5,
  /** Forecast horizon (GDD 7: two game hours) and sample step in game minutes without / with research. */
  forecastHours: 2,
  forecastStepMin: 60,
  forecastStepResearchedMin: 30,
  /** Forecast confidence without / with research. */
  forecastConfidence: 0.6,
  forecastConfidenceResearched: 0.9,
  /** Research project that sharpens the forecast (aerial reconnaissance). */
  forecastResearch: 'drones',
  windMinMps: 0,
  windMaxMps: 12,
  /** Wind speed range per weather (target drawn per spell); speed and direction drift slowly towards it. */
  windByWeather: {
    clear: [0, 6],
    rain: [2, 8],
    fog: [0, 2],
    snow: [1, 6],
    storm: [9, 12],
    heat: [0, 4],
    thunderstorm: [4, 10],
  } as Record<WeatherKind, readonly [number, number]>,
  windSpeedDriftMpsPerS: 0.05,
  windDirDriftDegPerS: 1.5,
  /** Heat lowers the morale target by moralePerMin while it lasts (at most moraleMalusMax), recovering afterwards. */
  moraleMalusMax: 15,
  moraleRecoverPerMin: 0.3,
  /** Spores, gas and smoke drift with this share of the wind speed. */
  hazardDriftShare: 0.5,
} as const;

export const FIRE = {
  /**
   * Spread chance per second from a burning building to each neighbour (gap up to neighbourGapM; closer = more
   * likely). Lowered from 0.01: with ~5 neighbours and 240 s of fuel that let every fire burn down the city.
   */
  spreadPerS: 0.002,
  /** Downwind neighbours at windRefMps or more: x downwindFactor; upwind: x upwindFactor (GDD 5, 7). */
  downwindFactor: 3,
  upwindFactor: 0.3,
  windRefMps: 8,
  neighbourGapM: 12,
  burnDurationS: 240,
  /** Ground fires: incendiary hit on streets and open ground, vegetation (parks, forest) burns longer. */
  groundBurnS: 20,
  vegetationBurnS: 90,
  /** Ground fire spreads to vegetation neighbours and into adjacent buildings (chance per second). */
  vegetationSpreadPerS: 0.02,
  groundToBuildingPerS: 0.01,
  /** Ignition chances: incendiary hit on a building, explosion next to a building (explosions damage it). */
  incendiaryBuildingChance: 0.15,
  explosionIgniteChance: 0.05,
  /** Fire field fades during the last fadeS of fuel. */
  fadeS: 30,
  /** Smoke level added per second by a burning cell, decay per second (0..255). */
  smokePerS: 60,
  groundSmokeShare: 0.3,
  smokeDecayPerS: 10,
  /** Unit A*: extra cost for a burning cell (straight step costs 10). */
  pathPenalty: 120,
  maxGroundFires: 4096,
  /** Burning streets are barriers for zombies unless rushing a close target (GDD 8 rule 6). */
  zombiesAvoidFire: true,
  smokeSightFactor: 0.5,
  smokeBlocksAirSupport: true,
  /**
   * Damage per second to whatever stands in a burning fire cell (applied once per second): zombies (as fire damage,
   * armor and weakness apply), civilians, and squads per member. Corpses there burn up.
   */
  damagePerS: { zombie: 0.75, civilian: 20, unitMember: 2 },
  /** Share of the unit damage a squad type shrugs off (1 = immune): the incendiary squad works in fire gear. */
  unitProtection: { incendiary: 1 } as Readonly<Record<string, number>>,
} as const;
