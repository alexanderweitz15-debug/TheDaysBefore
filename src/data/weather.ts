// Weather and time of day (GDD 7 table, GDD 5 Atmosphäre). Starting values from the GDD.
import type { Season, WeatherKind } from '../core/types/environment';

export interface WeatherEffect {
  /** Multipliers; 1 = no effect. */
  sight?: number;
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
  fog: { sight: 0.5 },
  snow: { zombieSpeedViralBacterial: 0.85, sporeEmission: 0, foodUse: 1.2, powerUse: 1.2 },
  storm: { airSupportAccuracy: 0.6, fireSpread: 1.5 },
  heat: { bacterialSpread: 1.3, sporeEmission: 0.7, fuelUse: 1.2, moralePerMin: -0.3 },
  thunderstorm: { radioRange: 0.6, powerCutsPerHour: 2, lightningFiresPerHour: 1 },
};

export const DAY_NIGHT = {
  /** Game day length at 1x in minutes (GDD 5: 16, adjustable 8–32). */
  dayLengthMin: 16,
  /** Night bonuses (GDD 7): sprinters and hunters +20 % speed, fungi emit spores at night. */
  nightSpeedBonus: { sprinter: 0.2, dog: 0.2 },
  /** Daylight penalty for light-averse parasitic types (GDD 7: -20 %). */
  dayLightAverseSpeed: 0.8,
  /** Sight without light at night, relative to day. */
  nightSightNoLight: 0.4,
  streetLightRadiusM: 18,
} as const;

/** Weather probabilities per season (GDD 7: season decides). */
export const SEASON_WEATHER: Record<Season, Partial<Record<WeatherKind, number>>> = {
  spring: { clear: 0.45, rain: 0.35, fog: 0.15, thunderstorm: 0.05 },
  summer: { clear: 0.5, heat: 0.25, thunderstorm: 0.15, storm: 0.1 },
  autumn: { clear: 0.3, rain: 0.35, fog: 0.25, storm: 0.1 },
  winter: { clear: 0.35, snow: 0.4, fog: 0.2, storm: 0.05 },
};

export const WEATHER_CHANGE = {
  /** Average weather duration in game minutes and forecast horizon (GDD 7: two game hours). */
  meanDurationMin: 40,
  forecastHours: 2,
  /** Forecast confidence without / with research. */
  forecastConfidence: 0.6,
  forecastConfidenceResearched: 0.9,
  windMinMps: 0,
  windMaxMps: 12,
} as const;

export const FIRE = {
  /** Spread chance per second to neighbour buildings, boosted downwind (GDD 5). */
  spreadPerS: 0.01,
  downwindFactor: 3,
  burnDurationS: 240,
  /** Burning streets are barriers for zombies unless rushing a close target (GDD 8 rule 6). */
  zombiesAvoidFire: true,
  smokeSightFactor: 0.5,
  smokeBlocksAirSupport: true,
} as const;
