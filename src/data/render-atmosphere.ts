// Atmosphere render values (M7, GDD 5, 7, 13). Display only, never read by the simulation.
import type { PathogenFamily } from '../core/commands';
import type { WeatherKind } from '../core/types/environment';
import type { TonePreset } from './radio/messages';

export const LIGHTING_LEVELS = ['off', 'simple', 'full'] as const;
export type LightingLevel = (typeof LIGHTING_LEVELS)[number];
export const WEATHER_FX_LEVELS = ['off', 'reduced', 'full'] as const;
export type WeatherFxLevel = (typeof WEATHER_FX_LEVELS)[number];
export const FIRE_SMOKE_LEVELS = ['off', 'simple', 'full'] as const;
export type FireSmokeLevel = (typeof FIRE_SMOKE_LEVELS)[number];

/** Darkness at full night per tone preset (alpha of the night layer); horror has darker nights (GDD 5). */
export const NIGHT_ALPHA: Record<TonePreset, number> = { sober: 0.78, dry: 0.78, horror: 0.93, bmovie: 0.68 };
/** Darkness scale per lighting level. */
export const LIGHTING_SCALE: Record<LightingLevel, number> = { off: 0, simple: 0.85, full: 1 };
/** Light texture edge in px, darkness texture divisor, and light sprite limits per level. */
export const LIGHT = {
  texPx: 64,
  /** The darkness render texture is screen size divided by this. */
  divisor: 4,
  maxSprites: { off: 0, simple: 220, full: 700 },
  /** Light field value (0..255) that counts as lit, and radius in cells of one lit cell. */
  minValue: 24,
  radiusCells: { simple: 1.6, full: 2.4 },
  /** Light radius in meters of event lights: muzzle flash, explosion (scaled by blast radius), fire cell. */
  muzzleM: 7,
  explosionFactor: 2.2,
  fireCellM: 7,
  /** Seconds an event light lasts. */
  muzzleS: 0.08,
  explosionS: 0.7,
  /** Night alpha below which the layer is hidden. */
  hideBelow: 0.02,
  /** Warm glow sprites (additive) only at full lighting. */
  glowAlpha: 0.35,
} as const;

/** Weather screen effects. Particle counts are per 1000x1000 px of screen at intensity 1. */
export const WEATHER_FX = {
  scale: { off: 0, reduced: 0.5, full: 1 },
  capacity: 1400,
  rain: { perMegaPx: 520, lenPx: 22, speedPx: 900, alpha: 0.6, widthPx: 1.4 },
  snow: { perMegaPx: 320, sizePx: 4.5, speedPx: 70, driftPx: 30, alpha: 0.85 },
  storm: { perMegaPx: 260, lenPx: 34, speedPx: 1500, alpha: 0.4, widthPx: 1.6 },
  /** Layer tints (alpha at intensity 1). */
  rainTint: 0.14,
  snowLayer: 0.3,
  fogAlpha: 0.5,
  fogBlobs: 7,
  heatTint: 0.18,
  /** Wet gloss ripples on the ground (full only). */
  ripples: { perMegaPx: 14, lifeMs: 600, maxPx: 12 },
  /** Wind pixels per second for particles at 1 m/s extra drift. */
  windDriftPx: 22,
  heatWaves: 6,
  heatDisplaceScale: 5,
} as const;

/** Lightning (thunderstorm): interval and flash. Photosensitivity guard: at most one per interval, soft, never with noFlashes. */
export const LIGHTNING = {
  minGapMs: 7000,
  maxGapMs: 22000,
  peakAlpha: 0.38,
  /** Dimmed peak and slower fade for photosensitive mode is not offered: flashes are off there. */
  fadeMs: 420,
} as const;

/** Fire and smoke from the sim fields (0..255 per cell). */
export const FIRE_RENDER = {
  fireMin: 16,
  smokeMax: 0.75,
  smokeMaxSimple: 0.6,
  /** Flame sprites: limit per level and size in meters. */
  maxFlames: { off: 0, simple: 120, full: 420 },
  flameM: 4.5,
  flameFlickerMs: 140,
  /** Smoke puffs rising from burning cells (full only). */
  maxPuffs: 160,
  puffLifeMs: 2600,
  puffSizeM: 5,
  /** Redraw the field textures at most this often (ms). */
  fieldRefreshMs: 250,
  /** Building outlines: fire cells covering this share of a footprint mean "burning". */
  burningShare: 0.15,
} as const;

/** Heat factor per pathogen family in the thermal view (0 cold, 1 hot). Fungal is nearly cold (GDD 5). */
export const THERMAL_HEAT: Record<PathogenFamily | 'animal' | 'patientZero', number> = {
  viral: 0.75,
  bacterial: 0.55,
  fungal: 0.1,
  parasitic: 0.65,
  chemical: 0.35,
  nanotech: 0.25,
  animal: 0.85,
  patientZero: 0.9,
};
export const THERMAL = {
  civilianHeat: 1,
  mapAlpha: 0.9,
  /** Only in the thermal view: unit blobs get this boost. */
  unitBoost: 1.5,
  fireHeat: 1,
} as const;

/** Mood effects (GDD 5): vignette strength by morale; shake itself lives in render-combat. */
export const MOOD = {
  /** Morale (0..100) below which the vignette starts and where it is full. */
  vignetteFrom: 55,
  vignetteFull: 10,
  maxAlpha: 0.65,
  /** Slow pulse of the vignette in ms (static with reduced motion). */
  pulseMs: 3200,
  pulseDepth: 0.12,
} as const;

/** Weather with a visible particle or tint effect. */
export const WEATHER_VISIBLE: readonly WeatherKind[] = [
  'rain',
  'fog',
  'snow',
  'storm',
  'heat',
  'thunderstorm',
];

/** Building state overlay (GDD 5): damaged cracks, ruin darkening. Alpha values. */
export const BUILDING_STATE = {
  damagedAlpha: 0.35,
  ruinAlpha: 0.7,
  crackCount: 4,
} as const;
