// Procedural audio tuning (GDD 5 Audio): mixer defaults, horde timbres per pathogen, ambient, music layers, radio.
import type { PathogenFamily } from '../core/commands';

export const MIX_DEFAULTS = { music: 55, radio: 70 } as const;

/** Mixer channels in settings order; labels are i18n keys. */
export const MIXER_CHANNELS = [
  { id: 'volMaster', label: 'settings.vol.master' },
  { id: 'volMusic', label: 'settings.vol.music' },
  { id: 'volEffects', label: 'settings.vol.effects' },
  { id: 'volAmbient', label: 'settings.vol.ambient' },
  { id: 'volRadio', label: 'settings.vol.radio' },
  { id: 'volUi', label: 'settings.vol.ui' },
] as const;

/** Horde carpet level: 0 below minCount, then log-scaled up to maxGain at fullCount. */
export const HORDE_CURVE = { minCount: 20, fullCount: 2000, maxGain: 0.5, smoothS: 0.4 } as const;

export interface CarpetTimbre {
  /** Noise source: white noise, sparse random clicks or a regular click train. */
  source: 'white' | 'crackle' | 'ticks';
  filter: BiquadFilterType;
  freq: number;
  q: number;
  /** Filter frequency wobble (Hz rate, Hz depth). */
  filterLfo?: readonly [number, number];
  /** Amplitude modulation (Hz rate, 0..1 depth). */
  ampLfo?: readonly [number, number];
  /** Optional tonal layer. */
  tone?: { type: OscillatorType; freq: number; gain: number; vibrato?: readonly [number, number] };
  gain: number;
}

export const HORDE_TIMBRE: Record<PathogenFamily, CarpetTimbre> = {
  viral: {
    source: 'white',
    filter: 'bandpass',
    freq: 1500,
    q: 3,
    filterLfo: [0.7, 600],
    tone: { type: 'sawtooth', freq: 720, gain: 0.12, vibrato: [5.5, 90] },
    gain: 1,
  },
  fungal: { source: 'crackle', filter: 'highpass', freq: 2600, q: 0.7, gain: 1.4 },
  parasitic: { source: 'ticks', filter: 'bandpass', freq: 2400, q: 4, ampLfo: [3, 0.5], gain: 1.3 },
  bacterial: {
    source: 'white',
    filter: 'lowpass',
    freq: 520,
    q: 6,
    filterLfo: [6, 260],
    ampLfo: [3.5, 0.5],
    gain: 1.1,
  },
  chemical: {
    source: 'white',
    filter: 'bandpass',
    freq: 260,
    q: 2,
    ampLfo: [9, 0.6],
    tone: { type: 'sawtooth', freq: 62, gain: 0.18 },
    gain: 1.1,
  },
  nanotech: {
    source: 'white',
    filter: 'bandpass',
    freq: 3200,
    q: 8,
    tone: { type: 'sawtooth', freq: 233, gain: 0.1, vibrato: [90, 6] },
    gain: 0.8,
  },
};

export const AMBIENT_MIX = {
  /** City hum: lowpass noise plus a faint tone, fades out when the outbreak starts. */
  city: { freq: 380, gain: 0.16, fadeInS: 1.5, fadeOutS: 6, hornFreq: 340, hornGain: 0.03 },
  /** Wind level = min(1, speed / maxMps) * gain, gusting with a slow LFO. */
  wind: { freq: 520, q: 0.8, maxMps: 20, gain: 0.35, gustHz: 0.15, gustDepth: 0.4, smoothS: 2 },
  /** Rain level per weather kind (multiplied by intensity). Unlisted kinds are silent. */
  rain: {
    freq: 5200,
    q: 0.5,
    gain: 0.3,
    byWeather: { rain: 1, storm: 1.4, thunderstorm: 1.6, fog: 0.2 },
    smoothS: 2,
  },
  /** Distant gunfire and sirens (ms ranges). */
  distantShot: { farmMs: [9000, 25000], outbreakMs: [4000, 12000], gain: 0.25 },
  siren: {
    everyMs: [30000, 70000],
    minPressure: 0.35,
    gain: 0.05,
    lowHz: 620,
    highHz: 880,
    cycleS: 1.2,
    cycles: 4,
  },
} as const;

export type MusicLayer = 'calm' | 'tension' | 'combat' | 'retreat';
export const MUSIC_LAYERS: readonly MusicLayer[] = ['calm', 'tension', 'combat', 'retreat'];

export const MUSIC = {
  /** Combat intensity: weighted events per second, smoothed. Enter and leave thresholds give hysteresis. */
  combatOn: 2.5,
  combatOff: 1,
  /** Intensity per second: shot weight, explosion weight, visible-zombie weight (per zombie). */
  weights: { shot: 1, explosion: 3, zombie: 0.01 },
  intensitySmoothS: 4,
  /** Morale (0..100) at or below which the retreat layer takes over during an outbreak (leave above +hysteresis). */
  retreatMorale: 25,
  retreatHysteresis: 8,
  /** Outbreak pressure (0..1) at which the farm phase turns tense. */
  tensionPressure: 0.2,
  /** Layer level when active, and crossfade time constant (s) in and out. */
  layerGain: 0.5,
  fadeInS: 2.5,
  fadeOutS: 3.5,
  /** Layer sounds: chord frequencies (Hz), filter and modulation. */
  calm: { freqs: [110, 164.8, 220, 261.6], type: 'triangle', cutoff: 700, lfoHz: 0.08, detune: 6 },
  tension: { freqs: [55, 77.8, 116.5], type: 'sawtooth', cutoff: 320, pulseHz: 1.1, pulseDepth: 0.4 },
  combat: { bassHz: 55, type: 'square', cutoff: 420, bpm: 132, stabHz: 220, stabGain: 0.35 },
  retreat: { freqs: [98, 116.5, 146.8], type: 'sine', cutoff: 500, lfoHz: 0.05, wailHz: 392, wailGain: 0.08 },
} as const;

export const RADIO_SOUND = {
  noiseMs: 260,
  noiseFreq: 1800,
  noiseQ: 1.2,
  info: { beepHz: [1000], gain: 0.25 },
  warning: { beepHz: [1200, 1200], gain: 0.4 },
  critical: { beepHz: [1500, 1100, 1500], gain: 0.8 },
  beepMs: 90,
  gapMs: 60,
  /** Max radio sounds queued per snapshot burst. */
  maxPerBurst: 2,
} as const;
