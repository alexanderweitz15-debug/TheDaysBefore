// Time of day, weather and wind (GDD 5 Atmosphäre, GDD 7 Wetter und Tageszeit). Runs once per second on its own
// RNG stream. Day phase follows the tick; weather is a schedule of spells drawn by season (so the forecast for the
// next two game hours is real); wind speed and direction drift. The per-second factors (sight, spores, zombie speed
// per type, economy) are read by the systems. Inactive in free mode (noon, clear, calm) unless set up explicitly.
import { TICK_RATE } from '../../core/loop';
import { createRng, deriveSeed, type Rng } from '../../core/rng';
import {
  type EnvironmentView,
  type Season,
  WEATHER_KINDS,
  type WeatherKind,
  type WindView,
} from '../../core/types/environment';
import { ZOMBIE_TYPES } from '../../core/types/zones';
import {
  DAY_NIGHT,
  SEASON_WEATHER,
  WEATHER_CHANGE,
  WEATHER_EFFECTS,
  type WeatherEffect,
} from '../../data/weather';
import { SPECIAL_TYPES } from '../../data/zombies/types';
import { R } from '../economy/economy';
import { HZ_GAS, HZ_SPORES } from '../infection/hazards';
import { ANGLE_UNITS, cosU, RAD_PER_UNIT, sinU, unitsFromRad } from '../math/trig';
import type { SimState } from '../state';
import { igniteBuilding } from './fires';
import { pushRadio, RE } from './radio';

/** RNG stream of weather and fire, independent of the simulation stream. */
const ENV_STREAM = 7;
const SEC = TICK_RATE;
const SEG = 8;
const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const WK = Object.fromEntries(WEATHER_KINDS.map((k, i) => [k, i])) as Record<WeatherKind, number>;

const eff = (key: keyof WeatherEffect, none = 1): Float64Array =>
  Float64Array.from(WEATHER_KINDS, (k) => WEATHER_EFFECTS[k][key] ?? none);
const E_SIGHT = eff('sight');
const E_SNIPER = eff('sniper');
const E_FIRE = eff('fireSpread');
const E_SPORE_RANGE = eff('sporeRange');
const E_SPORE_EMIT = eff('sporeEmission');
const E_WATER = eff('waterSpread');
const E_BACT = eff('bacterialSpread');
const E_COLD = eff('zombieSpeedViralBacterial');
const E_RADIO = eff('radioRange');
const E_FUEL = eff('fuelUse');
const E_FOOD = eff('foodUse');
const E_POWER = eff('powerUse');
const E_AIR = eff('airSupportAccuracy');
const E_MORALE = eff('moralePerMin', 0);
const E_CUTS = eff('powerCutsPerHour', 0);
const E_LIGHTNING = eff('lightningFiresPerHour', 0);
const W_MIN = Float64Array.from(WEATHER_KINDS, (k) => WEATHER_CHANGE.windByWeather[k][0]);
const W_MAX = Float64Array.from(WEATHER_KINDS, (k) => WEATHER_CHANGE.windByWeather[k][1]);

const NIGHT_BONUS = Float32Array.from(
  ZOMBIE_TYPES,
  (t) => (DAY_NIGHT.nightSpeedBonus as Partial<Record<string, number>>)[t] ?? 0,
);
const LIGHT_AVERSE = Uint8Array.from(ZOMBIE_TYPES, (t) =>
  (SPECIAL_TYPES as Partial<Record<string, { lightAverse?: boolean }>>)[t]?.lightAverse ? 1 : 0,
);
/** Family indices slowed by cold (FAMILY_ORDER: viral 0, bacterial 1). */
const COLD_FAMILIES = 0b11;

export class Environment {
  /** Time and weather run (missions, or set up explicitly). */
  active = false;
  readonly rng: Rng;
  /** Day phase at tick 0 (0..1) and ticks per game day. */
  phase0 = 0.5;
  readonly dayTicks = DAY_NIGHT.dayLengthMin * 60 * SEC;
  season = 0;
  /** Weather schedule: spell k runs from segStart[k] to segEnd[k]; spell 0 is the current one. */
  readonly segW = new Uint8Array(SEG);
  readonly segStart = new Int32Array(SEG);
  readonly segEnd = new Int32Array(SEG);
  readonly segInt = new Float32Array(SEG);
  readonly segWind = new Float32Array(SEG);
  segCount = 0;
  /** Wind: direction it blows to (angle units, sim trig convention), speed m/s. */
  windDir = 0;
  windSpeed = 0;
  /** Hazard drift accumulated but not yet applied (meters). */
  driftX = 0;
  driftY = 0;
  /** Thunderstorm power cut until this tick (exclusive). */
  powerCutUntil = -1;
  gridPowered = true;
  /** Cached per second. */
  dayPhase = 0.5;
  daylight = 1;
  sight = 1;
  sniper = 1;
  fireSpread = 1;
  sporeRange = 1;
  sporeEmission = 1;
  waterSpread = 1;
  bacterialSpread = 1;
  fuelUse = 1;
  foodUse = 1;
  powerUse = 1;
  radioRange = 1;
  airSupportAccuracy = 1;
  moralePerMin = 0;
  /** Morale target malus accumulated by the weather (heat), recovers at the same rate afterwards. */
  moraleMalus = 0;
  /** Speed factor per zombie type (cold, night, daylight). */
  readonly speedByType = new Float32Array(ZOMBIE_TYPES.length).fill(1);

  constructor(seed: number) {
    this.rng = createRng(deriveSeed(seed, ENV_STREAM));
  }

  get weather(): number {
    return this.segCount > 0 ? (this.segW[0] as number) : WK.clear;
  }

  get windX(): number {
    return cosU(this.windDir) * this.windSpeed;
  }

  get windY(): number {
    return sinU(this.windDir) * this.windSpeed;
  }

  get powerCut(): boolean {
    return this.powerCutUntil >= 0;
  }

  /** Day phase 0..1 at `tick`. */
  phaseAt(tick: number): number {
    const p = (this.phase0 + tick / this.dayTicks) % 1;
    return p < 0 ? p + 1 : p;
  }

  /** Ticks per game minute. */
  get minuteTicks(): number {
    return this.dayTicks / 1440;
  }

  /** Spell index covering `tick` (the last one if beyond the schedule). */
  segmentAt(tick: number): number {
    for (let k = 0; k < this.segCount; k++) if (tick < (this.segEnd[k] as number)) return k;
    return this.segCount - 1;
  }

  pickWeather(): number {
    const p = SEASON_WEATHER[SEASONS[this.season] as Season];
    let total = 0;
    for (const k of WEATHER_KINDS) total += p[k] ?? 0;
    let r = this.rng.nextFloat() * total;
    for (let w = 0; w < WEATHER_KINDS.length; w++) {
      const v = p[WEATHER_KINDS[w] as WeatherKind] ?? 0;
      if (v <= 0) continue;
      if (r < v) return w;
      r -= v;
    }
    return WK.clear;
  }

  /** Appends a spell of weather w starting at `start`. */
  append(start: number, w: number): void {
    const C = WEATHER_CHANGE;
    const m = this.minuteTicks;
    const span = 2 * (C.meanDurationMin - C.minDurationMin);
    const dur = Math.max(SEC, Math.round((C.minDurationMin + this.rng.nextFloat() * span) * m));
    const k = this.segCount++;
    this.segW[k] = w;
    this.segStart[k] = start;
    this.segEnd[k] = start + dur;
    this.segInt[k] = C.intensityMin + this.rng.nextFloat() * (1 - C.intensityMin);
    const lo = W_MIN[w] as number;
    this.segWind[k] = lo + this.rng.nextFloat() * ((W_MAX[w] as number) - lo);
  }

  /** Keeps spells scheduled beyond the forecast horizon. */
  fill(tick: number): void {
    const horizon = tick + WEATHER_CHANGE.forecastHours * 60 * this.minuteTicks;
    while (this.segCount < SEG && (this.segEnd[this.segCount - 1] as number) <= horizon)
      this.append(this.segEnd[this.segCount - 1] as number, this.pickWeather());
  }

  /** Drops finished spells; returns true when the weather changed. */
  advance(tick: number): boolean {
    let changed = false;
    while (this.segCount > 1 && tick >= (this.segEnd[0] as number)) {
      this.segW.copyWithin(0, 1);
      this.segStart.copyWithin(0, 1);
      this.segEnd.copyWithin(0, 1);
      this.segInt.copyWithin(0, 1);
      this.segWind.copyWithin(0, 1);
      this.segCount--;
      changed = true;
    }
    this.fill(tick);
    return changed;
  }

  hashArrays(): ArrayBufferView[] {
    return [
      this.rng.getState(),
      this.segW,
      this.segStart,
      this.segEnd,
      this.segInt,
      this.segWind,
      this.speedByType,
      Float64Array.of(
        this.active ? 1 : 0,
        this.phase0,
        this.season,
        this.segCount,
        this.windDir,
        this.windSpeed,
        this.driftX,
        this.driftY,
        this.powerCutUntil,
        this.gridPowered ? 1 : 0,
        this.daylight,
        this.sight,
        this.moraleMalus,
      ),
    ];
  }
}

export interface EnvironmentSetup {
  season?: Season;
  weather?: WeatherKind;
  dayPhase?: number;
}

/** Starts time and weather: day phase now = dayPhase, first spell = weather (defaults from data). */
export function setupEnvironment(s: SimState, o: EnvironmentSetup = {}): void {
  const e = s.env;
  e.active = true;
  s.radio.enabled = true;
  e.season = Math.max(0, SEASONS.indexOf(o.season ?? WEATHER_CHANGE.defaultSeason));
  const phase = o.dayPhase ?? DAY_NIGHT.startDayPhase;
  e.phase0 = (((phase - s.tick / e.dayTicks) % 1) + 1) % 1;
  e.segCount = 0;
  e.append(s.tick, WK[o.weather ?? 'clear'] ?? WK.clear);
  e.fill(s.tick);
  e.windSpeed = e.segWind[0] as number;
  e.windDir = e.rng.nextInt(0, ANGLE_UNITS);
  refresh(s, s.tick);
}

/** Replaces the current spell's weather (tests, scripted events); intensity optional. */
export function forceWeather(s: SimState, kind: WeatherKind, intensity?: number): void {
  const e = s.env;
  if (!e.active) setupEnvironment(s, { weather: kind });
  e.segW[0] = WK[kind];
  if (intensity !== undefined) e.segInt[0] = intensity;
  refresh(s, s.tick);
}

/** Sets the wind (tests, scenarios); it keeps drifting from there. */
export function setWind(s: SimState, dirRad: number, speedMps: number): void {
  s.env.windDir = unitsFromRad(dirRad) & (ANGLE_UNITS - 1);
  s.env.windSpeed = speedMps;
  s.env.segWind[0] = speedMps;
}

/** Sets the day phase now (tests, scenarios). */
export function setDayPhase(s: SimState, phase: number): void {
  const e = s.env;
  e.phase0 = (((phase - s.tick / e.dayTicks) % 1) + 1) % 1;
  refresh(s, s.tick);
}

/** Daylight 0..1 for a day phase: smoothstep over the twilight band of the sun height. */
export function daylightAt(phase: number): number {
  const h = -cosU(Math.round(phase * ANGLE_UNITS));
  const tw = DAY_NIGHT.twilight;
  const t = Math.min(1, Math.max(0, (h + tw) / (2 * tw)));
  return t * t * (3 - 2 * t);
}

/** Recomputes daylight, grid state and every factor from the current weather. */
function refresh(s: SimState, tick: number): void {
  const e = s.env;
  const w = e.weather;
  e.dayPhase = e.phaseAt(tick);
  e.daylight = daylightAt(e.dayPhase);
  const night = 1 - e.daylight;
  e.sight = E_SIGHT[w] as number;
  e.sniper = E_SNIPER[w] as number;
  e.fireSpread = E_FIRE[w] as number;
  e.sporeRange = E_SPORE_RANGE[w] as number;
  e.sporeEmission = (E_SPORE_EMIT[w] as number) * (1 + (DAY_NIGHT.nightSporeEmission - 1) * night);
  e.waterSpread = E_WATER[w] as number;
  e.bacterialSpread = E_BACT[w] as number;
  e.fuelUse = E_FUEL[w] as number;
  e.foodUse = E_FOOD[w] as number;
  e.powerUse = E_POWER[w] as number;
  e.radioRange = E_RADIO[w] as number;
  e.airSupportAccuracy = E_AIR[w] as number;
  e.moralePerMin = E_MORALE[w] as number;
  const cold = (COLD_FAMILIES >> s.outbreak.familyIndex) & 1 ? (E_COLD[w] as number) : 1;
  const averse = 1 - (1 - DAY_NIGHT.dayLightAverseSpeed) * e.daylight;
  for (let t = 0; t < e.speedByType.length; t++)
    e.speedByType[t] = cold * (1 + (NIGHT_BONUS[t] as number) * night) * (LIGHT_AVERSE[t] ? averse : 1);
  const bact = s.outbreak.familyIndex === 1 ? e.bacterialSpread : 1;
  s.outbreak.envFactor = bact;
  const was = e.gridPowered;
  e.gridPowered = !e.powerCut && s.eco.supply(R.power) >= DAY_NIGHT.gridMinCoverage;
  if (was && !e.gridPowered)
    pushRadio(s, RE.powerOut, s.eco.active ? s.eco.hqX : s.sizeM / 2, s.eco.active ? s.eco.hqY : s.sizeM / 2);
}

/** Wind drift: speed towards the spell's target, direction random walk; both clamped. */
function driftWind(e: Environment): void {
  const C = WEATHER_CHANGE;
  const target = e.segWind[0] as number;
  const d = target - e.windSpeed;
  const step = C.windSpeedDriftMpsPerS;
  e.windSpeed = Math.min(
    C.windMaxMps,
    Math.max(C.windMinMps, e.windSpeed + Math.max(-step, Math.min(step, d))),
  );
  const maxTurn = Math.max(1, Math.round((C.windDirDriftDegPerS / 360) * ANGLE_UNITS));
  e.windDir = (e.windDir + e.rng.nextInt(-maxTurn, maxTurn + 1)) & (ANGLE_UNITS - 1);
}

/** Thunderstorm: random power cuts and lightning fires (rates per game hour). */
function storms(s: SimState, tick: number): void {
  const e = s.env;
  if (e.powerCutUntil >= 0 && tick >= e.powerCutUntil) e.powerCutUntil = -1;
  const w = e.weather;
  const hourS = e.dayTicks / 24 / SEC;
  const cuts = E_CUTS[w] as number;
  if (cuts > 0 && e.powerCutUntil < 0 && e.rng.nextFloat() < cuts / hourS)
    e.powerCutUntil = tick + DAY_NIGHT.powerCutS * SEC;
  const fires = E_LIGHTNING[w] as number;
  const B = s.map.buildings;
  if (fires > 0 && B.count > 0 && e.rng.nextFloat() < fires / hourS)
    igniteBuilding(s, e.rng.nextInt(0, B.count), false);
}

/** Spores, gas and smoke drift with the wind: whole 8 m cells once the accumulated drift reaches a cell. */
function driftHazards(s: SimState): void {
  const e = s.env;
  const share = WEATHER_CHANGE.hazardDriftShare;
  e.driftX += e.windX * share;
  e.driftY += e.windY * share;
  const cm = s.hazards.cellM;
  let sx = 0;
  let sy = 0;
  if (e.driftX >= cm) sx = 1;
  else if (e.driftX <= -cm) sx = -1;
  if (e.driftY >= cm) sy = 1;
  else if (e.driftY <= -cm) sy = -1;
  if (sx === 0 && sy === 0) return;
  e.driftX -= sx * cm;
  e.driftY -= sy * cm;
  const h = s.hazards;
  if (h.active) {
    h.shift(HZ_SPORES, sx, sy);
    h.shift(HZ_GAS, sx, sy);
  }
  if (s.fires.smokeActive) s.fires.shiftSmoke(sx, sy);
}

/** GDD 4 step 1 (environment): once per second while active. */
export function updateEnvironment(s: SimState, tick: number): void {
  const e = s.env;
  if (!e.active || tick % SEC !== 0) return;
  if (e.advance(tick)) pushRadio(s, RE.weatherChange, s.sizeM / 2, s.sizeM / 2, e.weather);
  driftWind(e);
  storms(s, tick);
  refresh(s, tick);
  const m = e.moralePerMin / 60;
  e.moraleMalus =
    m < 0
      ? Math.max(-WEATHER_CHANGE.moraleMalusMax, e.moraleMalus + m)
      : Math.min(0, e.moraleMalus + WEATHER_CHANGE.moraleRecoverPerMin / 60);
  driftHazards(s);
}

export function windView(e: Environment): WindView {
  return { dirRad: e.windDir * RAD_PER_UNIT, speedMps: e.windSpeed };
}

/** EnvironmentView for the MissionView (forecast sampled every step; coarser without research). */
export function environmentView(s: SimState): EnvironmentView {
  const e = s.env;
  const C = WEATHER_CHANGE;
  const researched = s.research.done(C.forecastResearch);
  const forecast: EnvironmentView['forecast'] = [];
  if (e.active) {
    const step = (researched ? C.forecastStepResearchedMin : C.forecastStepMin) * e.minuteTicks;
    const steps = Math.round((C.forecastHours * 60 * e.minuteTicks) / step);
    for (let k = 1; k <= steps; k++) {
      const t = s.tick + Math.round(k * step);
      forecast.push({
        atDayPhase: e.phaseAt(t),
        weather: WEATHER_KINDS[e.segW[e.segmentAt(t)] as number] as WeatherKind,
        confidence: researched ? C.forecastConfidenceResearched : C.forecastConfidence,
      });
    }
  }
  return {
    dayPhase: e.active ? e.phaseAt(s.tick) : 0.5,
    daylight: e.daylight,
    weather: WEATHER_KINDS[e.weather] as WeatherKind,
    intensity: e.active ? (e.segInt[0] as number) : 0,
    wind: windView(e),
    forecast,
    gridPowered: e.gridPowered,
  };
}
