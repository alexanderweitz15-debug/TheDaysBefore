// M7-A: time of day, weather, wind, light and sight (GDD 5 Atmosphäre, GDD 7 Wetter und Tageszeit). Fixed seeds.
import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../../core/loop';
import { WEATHER_KINDS } from '../../core/types/environment';
import { ZOMBIE_TYPES } from '../../core/types/zones';
import { DAY_NIGHT, WEATHER_CHANGE } from '../../data/weather';
import { findTarget } from '../combat/targeting';
import { emptyWorld, unitAt, zombieAt } from '../combat/test-fixtures';
import { FM_ON_COMMAND } from '../combat/units';
import { missionWorld, run } from '../economy/test-fixtures';
import { HZ_SPORES } from '../infection/hazards';
import type { SimState } from '../state';
import { CityWorld } from '../world';
import {
  daylightAt,
  forceWeather,
  setDayPhase,
  setupEnvironment,
  setWind,
  updateEnvironment,
} from './environment';
import { updateLight } from './light';

const SEC = TICK_RATE;
const T = (name: string): number => ZOMBIE_TYPES.indexOf(name as (typeof ZOMBIE_TYPES)[number]);

/** Runs the environment (and light) once per second for `secs` seconds without stepping the world. */
function seconds(s: SimState, secs: number): void {
  for (let k = 0; k < secs; k++) {
    s.tick += SEC - (s.tick % SEC);
    updateEnvironment(s, s.tick);
    s.tick += 10;
    updateLight(s, s.tick);
  }
}

describe('time of day', () => {
  it('a day lasts dayLengthMin, starts at the scenario phase and has twilight', () => {
    const w = missionWorld({ startDayPhase: 0.5 });
    const e = w.s.env;
    expect(e.dayTicks).toBe(DAY_NIGHT.dayLengthMin * 60 * SEC);
    expect(w.mission().environment.dayPhase).toBeCloseTo(0.5, 6);
    expect(w.mission().environment.daylight).toBe(1);
    run(w, 1200);
    expect(w.mission().environment.dayPhase).toBeCloseTo(0.5 + 1200 / e.dayTicks, 6);
    expect(e.phaseAt(w.s.tick + e.dayTicks)).toBeCloseTo(e.phaseAt(w.s.tick), 9);
    expect(daylightAt(0)).toBe(0);
    expect(daylightAt(0.5)).toBe(1);
    expect(daylightAt(0.25)).toBeCloseTo(0.5, 2);
    expect(daylightAt(0.27)).toBeGreaterThan(0.5);
    expect(daylightAt(0.27)).toBeLessThan(1);
    // Default start phase from the data.
    expect(missionWorld().mission().environment.dayPhase).toBeCloseTo(DAY_NIGHT.startDayPhase, 6);
    // Free mode: noon, clear, calm, powered.
    const f = new CityWorld(31337, { size: 'small' });
    expect(f.s.env.active).toBe(false);
    expect(f.s.env.daylight).toBe(1);
  });
});

describe('weather', () => {
  const sequence = (season: 'winter' | 'summer'): string[] => {
    const w = missionWorld({ season });
    const s = w.s;
    const out: string[] = [];
    for (let k = 0; k < 6000; k++) {
      s.tick += SEC;
      if (s.env.advance(s.tick)) out.push(WEATHER_KINDS[s.env.weather] as string);
    }
    return out;
  };

  it('changes by season, reproducibly, with a forecast for two game hours', () => {
    const a = sequence('winter');
    expect(a).toEqual(sequence('winter'));
    expect(a.length).toBeGreaterThan(10);
    expect(new Set(a)).toContain('snow');
    for (const k of a) expect(['clear', 'snow', 'fog', 'storm']).toContain(k);
    const b = sequence('summer');
    expect(new Set(b)).toContain('heat');
    expect(b).not.toContain('snow');
    // Durations within the data range (game minutes).
    const e = missionWorld({ season: 'autumn' }).s.env;
    for (let k = 0; k < e.segCount; k++) {
      const min = ((e.segEnd[k] as number) - (e.segStart[k] as number)) / e.minuteTicks;
      expect(min).toBeGreaterThanOrEqual(WEATHER_CHANGE.minDurationMin - 0.01);
      expect(min).toBeLessThanOrEqual(
        2 * WEATHER_CHANGE.meanDurationMin - WEATHER_CHANGE.minDurationMin + 0.01,
      );
    }
    const w = missionWorld({ season: 'autumn', startWeather: 'rain' });
    const v = w.mission().environment;
    expect(v.weather).toBe('rain');
    expect(v.forecast.length).toBe(WEATHER_CHANGE.forecastHours * (60 / WEATHER_CHANGE.forecastStepMin));
    expect(v.forecast[0]?.confidence).toBe(WEATHER_CHANGE.forecastConfidence);
    const last = v.forecast[v.forecast.length - 1];
    const at = w.s.tick + WEATHER_CHANGE.forecastHours * 60 * w.s.env.minuteTicks;
    expect(last?.weather).toBe(WEATHER_KINDS[w.s.env.segW[w.s.env.segmentAt(at)] as number]);
    expect(v.intensity).toBeGreaterThanOrEqual(WEATHER_CHANGE.intensityMin);
  });

  it('wind speed and direction drift slowly within the weather range', () => {
    const w = missionWorld({ startWeather: 'storm' });
    const s = w.s;
    const e = s.env;
    const dir0 = e.windDir;
    const speeds: number[] = [];
    let maxStep = 0;
    let last = e.windSpeed;
    for (let k = 0; k < 30; k++) {
      forceWeather(s, 'storm');
      seconds(s, 1);
      maxStep = Math.max(maxStep, Math.abs(e.windSpeed - last));
      last = e.windSpeed;
      speeds.push(e.windSpeed);
    }
    expect(maxStep).toBeLessThanOrEqual(WEATHER_CHANGE.windSpeedDriftMpsPerS + 1e-9);
    for (const v of speeds) expect(v).toBeGreaterThanOrEqual(WEATHER_CHANGE.windByWeather.storm[0] - 1);
    expect(e.windDir).not.toBe(dir0);
    const turned = Math.abs(((((e.windDir - dir0) % 4096) + 6144) % 4096) - 2048);
    expect(turned).toBeLessThan(4096 * ((WEATHER_CHANGE.windDirDriftDegPerS * 30) / 360) + 1);
  });

  it('wind carries spores downwind; calm keeps them in place', () => {
    const centroid = (wind: number): number => {
      const w = emptyWorld();
      const s = w.s;
      setupEnvironment(s, { weather: 'clear', dayPhase: 0.5 });
      setWind(s, 0, wind);
      s.hazards.emit(HZ_SPORES, 400, 400, 12, 200);
      seconds(s, 20);
      const h = s.hazards;
      let sum = 0;
      let wsum = 0;
      for (let c = 0; c < h.cells; c++) {
        const v = h.level[HZ_SPORES * h.cells + c] as number;
        sum += v * ((c % h.side) + 0.5) * h.cellM;
        wsum += v;
      }
      return sum / wsum;
    };
    expect(centroid(0)).toBeCloseTo(400, 0);
    // 10 m/s x drift share 0.5 x 20 s = 100 m, in whole 8 m cells.
    expect(centroid(10)).toBeGreaterThan(480);
    expect(centroid(10)).toBeLessThan(520);
  });

  it('table effects: sight, fog snipers, cold slows viral and bacterial, fungi rest, heat, night and day speeds', () => {
    const w = missionWorld({ pathogen: 'viral', startDayPhase: 0.5 });
    const s = w.s;
    const e = s.env;
    forceWeather(s, 'rain');
    expect(e.sight).toBe(0.8);
    expect(e.fireSpread).toBe(0.5);
    expect(e.sporeRange).toBe(1.5);
    forceWeather(s, 'fog');
    expect(e.sight).toBe(0.5);
    expect(e.sniper).toBe(0.3);
    forceWeather(s, 'snow');
    expect(e.speedByType[T('walker')]).toBeCloseTo(0.85, 6);
    expect(e.sporeEmission).toBe(0);
    expect(e.foodUse).toBe(1.2);
    forceWeather(s, 'clear');
    expect(e.speedByType[T('walker')]).toBe(1);
    // Parasitic hordes do not slow in the cold; light-averse types are slower by day.
    const p = missionWorld({ pathogen: 'parasitic', startDayPhase: 0.5 }).s;
    forceWeather(p, 'snow');
    expect(p.env.speedByType[T('walker')]).toBe(1);
    expect(p.env.speedByType[T('puppeteer')]).toBeCloseTo(DAY_NIGHT.dayLightAverseSpeed, 6);
    setDayPhase(p, 0);
    expect(p.env.speedByType[T('puppeteer')]).toBe(1);
    expect(p.env.speedByType[T('dog')]).toBeCloseTo(1.2, 6);
    expect(p.env.sporeEmission).toBe(0);
    setDayPhase(s, 0);
    expect(e.speedByType[T('sprinter')]).toBeCloseTo(1.2, 6);
    expect(e.sporeEmission).toBeCloseTo(DAY_NIGHT.nightSporeEmission, 6);
    // Heat: bacterial infection +30 %, morale target sinks while it lasts.
    const b = missionWorld({ pathogen: 'bacterial' }).s;
    const c0 = b.outbreak.infectChance(0);
    forceWeather(b, 'heat');
    expect(b.outbreak.infectChance(0)).toBeCloseTo(c0 * 1.3, 9);
    expect(b.env.fuelUse).toBe(1.2);
    seconds(b, 120);
    expect(b.env.moraleMalus).toBeCloseTo(-0.6, 6);
  });

  it('cold slows a viral zombie on the move by 15 %', () => {
    const dist = (weather: 'clear' | 'snow'): number => {
      const w = emptyWorld();
      const s = w.s;
      setupEnvironment(s, { weather, dayPhase: 0.5 });
      const z = zombieAt(w, 30, 50);
      const u = unitAt(w, 'infantry', 50, 50);
      s.units.fireMode[u] = FM_ON_COMMAND;
      run(w, 20);
      const x0 = s.zombies.posX[z] as number;
      run(w, 40);
      return (s.zombies.posX[z] as number) - x0;
    };
    const clear = dist('clear');
    expect(clear).toBeGreaterThan(1);
    expect(dist('snow') / clear).toBeCloseTo(0.85, 2);
  });

  it('thunderstorm cuts power and lightning sets buildings on fire', () => {
    const w = missionWorld();
    const s = w.s;
    let cuts = 0;
    for (let k = 0; k < 600; k++) {
      forceWeather(s, 'thunderstorm');
      const was = s.env.powerCut;
      seconds(s, 1);
      if (!was && s.env.powerCut) cuts++;
    }
    expect(cuts).toBeGreaterThan(5);
    expect(s.fires.bCount).toBeGreaterThan(3);
    expect(w.mission().radio.some((m) => m.key === 'powerOut')).toBe(true);
  });
});

describe('light and sight', () => {
  it('street lights go dark in a power cut; night sight is shorter without light', () => {
    const w = emptyWorld();
    const s = w.s;
    setupEnvironment(s, { weather: 'clear', dayPhase: 0 });
    seconds(s, 1);
    const L = s.light;
    let lamp = -1;
    for (let c = 0; c < L.base.length; c++)
      if ((L.base[c] as number) >= DAY_NIGHT.streetLight * 0.9 && s.fires.cellBuilding[c] === -1) {
        lamp = c;
        break;
      }
    expect(lamp).toBeGreaterThanOrEqual(0);
    expect(s.env.gridPowered).toBe(true);
    expect(L.light[lamp]).toBeGreaterThan(150);
    s.env.powerCutUntil = s.tick + 100 * SEC;
    seconds(s, 1);
    expect(s.env.gridPowered).toBe(false);
    expect(L.light[lamp]).toBe(0);
    expect(L.vis[lamp]).toBeCloseTo(DAY_NIGHT.nightSightNoLight, 6);
    // Infantry (40 m) sees a zombie at 32 m by day, not at night without light.
    const z = zombieAt(w, 52, 50);
    unitAt(w, 'infantry', 20, 50);
    s.zombieBuckets.build(s.zombies);
    s.density.build(s.zombies);
    const find = (): number => findTarget(s, 20, 50, 0, 40, 20, 50, 40, false);
    expect(find()).toBe(-1);
    setDayPhase(s, 0.5);
    seconds(s, 1);
    expect(find()).toBe(z);
    // Fog halves sight by day too.
    forceWeather(s, 'fog');
    seconds(s, 1);
    expect(L.visAt(20, 50)).toBeCloseTo(0.5, 6);
    expect(find()).toBe(-1);
  });

  it('a lit target is seen at night (muzzle flash, fire)', () => {
    const w = emptyWorld();
    const s = w.s;
    setupEnvironment(s, { weather: 'clear', dayPhase: 0 });
    s.env.powerCutUntil = s.tick + 100 * SEC;
    const u = unitAt(w, 'infantry', 20, 50);
    s.units.lastShot[u] = s.tick;
    seconds(s, 1);
    s.units.lastShot[u] = s.tick;
    s.tick += SEC - (s.tick % SEC) + 10;
    updateLight(s, s.tick);
    expect(s.light.lightAt(20, 50)).toBeGreaterThan(100);
    expect(s.light.lightAt(80, 50)).toBe(0);
  });
});
