// M7 acceptance (plan M7, GDD 5 Atmosphäre, 7 Wetter und Tageszeit, 13 Barrierefreiheit): radio texts complete in
// every tone preset and language, every atmosphere effect can be switched off, a mission with weather and night
// is deterministic.
import { afterEach, describe, expect, it } from 'vitest';
import type { Command } from '../src/core/commands';
import { runHeadless } from '../src/core/headless';
import { SimHost } from '../src/core/sim-host';
import type { RadioMessage, WeatherKind } from '../src/core/types/environment';
import type { CreateWorld } from '../src/core/types/sim';
import { GRAPHICS_PRESET_VALUES, GRAPHICS_PRESETS } from '../src/data/game';
import { de } from '../src/data/i18n/de';
import { en } from '../src/data/i18n/en';
import { RADIO_EVENTS, RADIO_RULES, TONE_PRESETS, type TonePreset } from '../src/data/radio/messages';
import { FIRE_SMOKE_LEVELS, LIGHTING_LEVELS, WEATHER_FX_LEVELS } from '../src/data/render-atmosphere';
import { scenario } from '../src/sim/economy/test-fixtures';
import { setWind } from '../src/sim/environment/environment';
import { igniteBuilding } from '../src/sim/environment/fires';
import { CityWorld } from '../src/sim/world';
import { radioText } from '../src/ui/radio-text';
import {
  applyGraphicsPreset,
  PARTICLE_LEVELS,
  resetSettings,
  SETTING_DEFAULTS,
  setSetting,
  settings,
  VIOLENCE_LEVELS,
} from '../src/ui/settings/store';

type Table = Record<string, string>;
const TABLES: Record<'de' | 'en', Table> = { de: de as Table, en: en as Table };
const EVENTS = Object.keys(RADIO_EVENTS) as (keyof typeof RADIO_EVENTS)[];
const variantCount = (event: keyof typeof RADIO_EVENTS, preset: TonePreset): number =>
  (RADIO_EVENTS[event] as Partial<Record<TonePreset, number>>)[preset] ?? 0;

/** Numbering starts at 0 or 1 (radioText accepts both). */
function variantKeys(table: Table, event: string, preset: string, count: number): string[] {
  const base = `radio.${event}.${preset}.0` in table ? 0 : 1;
  return Array.from({ length: count }, (_, i) => `radio.${event}.${preset}.${base + i}`);
}

const msg = (key: string, tick = 0): RadioMessage => ({
  tick,
  key,
  priority: 'warning',
  sector: 3,
  x: 0,
  y: 0,
  params: { count: 12, pct: 20, buildings: 4, weather: 1, mutation: 1, regiment: 1 },
});

describe('M7: radio completeness', () => {
  for (const lang of ['de', 'en'] as const) {
    it(`every event has at least one non-empty variant per tone preset in ${lang}`, () => {
      const missing: string[] = [];
      for (const event of EVENTS) {
        for (const preset of TONE_PRESETS) {
          const count = variantCount(event, preset);
          if (count < 1) {
            missing.push(`${event}.${preset}: no variant declared`);
            continue;
          }
          const table = TABLES[lang];
          for (const key of variantKeys(table, event, preset, count)) {
            if (!table[key] || table[key].trim() === '') missing.push(`${lang}: ${key}`);
          }
        }
      }
      expect(missing).toEqual([]);
    });

    it(`templates in ${lang} only use known placeholders`, () => {
      const bad: string[] = [];
      const table = TABLES[lang];
      for (const event of EVENTS) {
        const allowed = new Set(['sector', ...RADIO_RULES[event].params]);
        for (const preset of TONE_PRESETS) {
          for (const key of variantKeys(table, event, preset, variantCount(event, preset))) {
            for (const m of (table[key] ?? '').matchAll(/\{(\w+)\}/g)) {
              if (!allowed.has(m[1] as string)) bad.push(`${key}: {${m[1]}}`);
            }
          }
        }
      }
      expect(bad).toEqual([]);
    });
  }

  it('de and en declare the same radio keys', () => {
    const radioKeys = (t: Table): string[] =>
      Object.keys(t)
        .filter((k) => k.startsWith('radio.'))
        .sort();
    expect(radioKeys(TABLES.en)).toEqual(radioKeys(TABLES.de));
  });

  describe('fallback to sober', () => {
    const events = RADIO_EVENTS as unknown as Record<string, Partial<Record<TonePreset, number>>>;
    afterEach(() => {
      resetSettings(['language']);
    });

    for (const lang of ['de', 'en'] as const) {
      it(`a missing preset gives the sober text, never the raw key (${lang})`, () => {
        settings.language.value = lang;
        const saved = events.wallBreached as Partial<Record<TonePreset, number>>;
        const horror = saved.horror;
        try {
          const sober = radioText(msg('wallBreached', 1), 'sober');
          delete saved.horror;
          const got = radioText(msg('wallBreached', 1), 'horror');
          expect(got).toBe(sober);
          expect(got.startsWith('radio.')).toBe(false);
          expect(got).toContain('3');
        } finally {
          saved.horror = horror;
        }
      });

      it(`a declared variant without text gives the sober text (${lang})`, () => {
        settings.language.value = lang;
        const saved = events.hordeIncoming as Partial<Record<TonePreset, number>>;
        const bmovie = saved.bmovie;
        try {
          // 3 declared variants but only 2 written: tick 2 selects the missing third one.
          saved.bmovie = 3;
          const got = radioText(msg('hordeIncoming', 2), 'bmovie');
          expect(got.startsWith('radio.')).toBe(false);
          expect(got).toBe(radioText(msg('hordeIncoming', 2), 'sober'));
        } finally {
          saved.bmovie = bmovie;
        }
      });

      it(`all event and preset combinations render real text (${lang})`, () => {
        settings.language.value = lang;
        for (const event of EVENTS) {
          for (const preset of TONE_PRESETS) {
            for (let tick = 0; tick < 4; tick++) {
              const text = radioText(msg(event, tick), preset);
              expect(text, `${event}.${preset}@${tick}`).not.toMatch(/^radio\./);
              expect(text).not.toMatch(/\{\w+\}/);
            }
          }
        }
      });
    }
  });
});

describe('M7: effect switches (GDD 5, 13)', () => {
  afterEach(() => {
    resetSettings();
  });

  it('every atmosphere option has an off value in its option set', () => {
    expect(LIGHTING_LEVELS).toContain('off');
    expect(WEATHER_FX_LEVELS).toContain('off');
    expect(FIRE_SMOKE_LEVELS).toContain('off');
    expect(PARTICLE_LEVELS).toContain('off');
    expect(VIOLENCE_LEVELS).toContain('off');
  });

  it('every atmosphere option can be switched off through the store', () => {
    setSetting('lighting', 'off');
    setSetting('weatherFx', 'off');
    setSetting('fireSmoke', 'off');
    setSetting('particles', 'off');
    setSetting('violence', 'off');
    setSetting('vignette', false);
    setSetting('screenShake', false);
    setSetting('noFlashes', true);
    expect(settings.lighting.value).toBe('off');
    expect(settings.weatherFx.value).toBe('off');
    expect(settings.fireSmoke.value).toBe('off');
    expect(settings.particles.value).toBe('off');
    expect(settings.violence.value).toBe('off');
    expect(settings.vignette.value).toBe(false);
    expect(settings.screenShake.value).toBe(false);
    expect(settings.noFlashes.value).toBe(true);
  });

  it('defaults are valid options of their sets', () => {
    expect(LIGHTING_LEVELS).toContain(SETTING_DEFAULTS.lighting);
    expect(WEATHER_FX_LEVELS).toContain(SETTING_DEFAULTS.weatherFx);
    expect(FIRE_SMOKE_LEVELS).toContain(SETTING_DEFAULTS.fireSmoke);
    expect(PARTICLE_LEVELS).toContain(SETTING_DEFAULTS.particles);
  });

  it('graphics presets set light, weather, fire/smoke and particles', () => {
    for (const preset of GRAPHICS_PRESETS) {
      if (preset === 'custom') continue;
      const v = GRAPHICS_PRESET_VALUES[preset];
      for (const k of ['lighting', 'weatherFx', 'fireSmoke', 'particles'] as const) {
        expect(v[k], `${preset}.${k}`).toBeDefined();
        expect(settings[k].value).toBeDefined();
      }
      applyGraphicsPreset(preset);
      expect(settings.graphicsPreset.value).toBe(preset);
      expect(settings.lighting.value).toBe(v.lighting);
      expect(settings.weatherFx.value).toBe(v.weatherFx);
      expect(settings.fireSmoke.value).toBe(v.fireSmoke);
      expect(settings.particles.value).toBe(v.particles);
    }
  });

  it('the low preset is not heavier than medium and high in every atmosphere option', () => {
    const rank = (set: readonly string[], v: string): number => set.indexOf(v);
    const L = GRAPHICS_PRESET_VALUES.low;
    const M = GRAPHICS_PRESET_VALUES.medium;
    const H = GRAPHICS_PRESET_VALUES.high;
    for (const [set, k] of [
      [LIGHTING_LEVELS, 'lighting'],
      [WEATHER_FX_LEVELS, 'weatherFx'],
      [FIRE_SMOKE_LEVELS, 'fireSmoke'],
      [PARTICLE_LEVELS, 'particles'],
    ] as const) {
      expect(rank(set, L[k])).toBeLessThanOrEqual(rank(set, M[k]));
      expect(rank(set, M[k])).toBeLessThanOrEqual(rank(set, H[k]));
    }
  });

  it('changing an atmosphere option by hand switches the preset to custom', () => {
    applyGraphicsPreset('high');
    setSetting('lighting', 'off');
    expect(settings.graphicsPreset.value).toBe('custom');
  });
});

describe('M7: mission with weather and night is deterministic', () => {
  const TICKS = 2000;
  const SEED = 77_007;
  const FIRES = 6;

  const mission = (weather: WeatherKind, dayPhase: number) =>
    scenario({ seed: SEED, season: 'autumn', startWeather: weather, startDayPhase: dayPhase });

  /** Mission world plus wind and a few fires, so weather, light, fire and radio all enter the hash. */
  const create: CreateWorld = (seed, options) => {
    const w = new CityWorld(seed, options);
    setWind(w.s, 0.6, 9);
    const total = w.map.buildings.count;
    for (let i = 0; i < FIRES; i++) igniteBuilding(w.s, Math.floor(((i + 0.5) * total) / FIRES), false);
    return w;
  };

  const spawn = (tick: number, x: number, y: number, count: number): Command => ({
    tick,
    playerId: 0,
    type: 'DebugSpawn',
    payload: { x, y, count, kind: 'zombie' },
  });
  const COMMANDS: Command[] = [
    spawn(5, 250, 250, 300),
    spawn(400, 700, 600, 300),
    spawn(1500, 500, 800, 200),
  ];

  const run = (weather: WeatherKind, dayPhase: number, makeWorld: CreateWorld = create): string =>
    runHeadless(makeWorld, SEED, { size: 'small', scenario: mission(weather, dayPhase) }, TICKS, COMMANDS)
      .hash;

  it('the scenario starts at night in rain', () => {
    const host = new SimHost(
      SEED,
      { size: 'small', scenario: mission('rain', 0) },
      create,
      () => {},
      () => 0,
    );
    host.runTick();
    const env = host.world.mission().environment;
    expect(env.weather).toBe('rain');
    expect(env.daylight).toBeLessThan(0.2);
  });

  it('runs 2000 ticks twice with the same hash', () => {
    const a = run('rain', 0);
    const b = run('rain', 0);
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]+$/);
  }, 120_000);

  it('weather and time of day change the outcome (the environment is part of the hash)', () => {
    const night = run('rain', 0);
    const noon = run('clear', 0.5);
    expect(night).not.toBe(noon);
  }, 120_000);
});
