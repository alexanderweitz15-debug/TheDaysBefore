// Pure audio decisions (unit-tested): horde loudness, music layer choice, new radio messages.
import { HORDE_CURVE, MUSIC, type MusicLayer } from '../../data/audio';

/** Horde carpet level 0..maxGain for a number of visible zombies (log curve between min and full count). */
export function hordeLevel(visible: number, c: typeof HORDE_CURVE = HORDE_CURVE): number {
  if (!(visible >= c.minCount)) return 0;
  const t = Math.log(visible / c.minCount) / Math.log(c.fullCount / c.minCount);
  return Math.min(1, t) * c.maxGain;
}

export interface MusicInput {
  phase: 'farm' | 'outbreak' | 'defense' | 'ended';
  /** 0..1 outbreak pressure; also true when any warning sign is open. */
  pressure: number;
  warnings: number;
  /** Smoothed combat intensity (see MUSIC.weights). */
  intensity: number;
  morale: number;
}

/** Chooses the music layer; the previous layer gives hysteresis. */
export function pickMusicLayer(i: MusicInput, prev: MusicLayer): MusicLayer {
  if (i.phase === 'ended') return 'calm';
  if (i.phase === 'farm') return i.warnings > 0 || i.pressure >= MUSIC.tensionPressure ? 'tension' : 'calm';
  const retreatLimit = MUSIC.retreatMorale + (prev === 'retreat' ? MUSIC.retreatHysteresis : 0);
  if (i.morale <= retreatLimit) return 'retreat';
  const combatLimit = prev === 'combat' ? MUSIC.combatOff : MUSIC.combatOn;
  return i.intensity >= combatLimit ? 'combat' : 'tension';
}

/** Target gain per layer: only the chosen one is audible. */
export function layerTargets(layer: MusicLayer): Record<MusicLayer, number> {
  const g = MUSIC.layerGain;
  return {
    calm: layer === 'calm' ? g : 0,
    tension: layer === 'tension' ? g : 0,
    combat: layer === 'combat' ? g : 0,
    retreat: layer === 'retreat' ? g : 0,
  };
}

/** Moves a smoothed intensity toward the instantaneous rate over dtS seconds. */
export function smoothIntensity(prev: number, rate: number, dtS: number): number {
  const k = 1 - Math.exp(-dtS / MUSIC.intensitySmoothS);
  return prev + (rate - prev) * k;
}

export interface RadioLike {
  tick: number;
  key: string;
  sector: number;
  priority: 'critical' | 'warning' | 'info';
}

export const radioSig = (m: RadioLike): string => `${m.tick}:${m.key}:${m.sector}`;

/** Messages not in `seen`; `seen` is replaced with the current list's signatures. */
export function newRadio<T extends RadioLike>(list: readonly T[], seen: Set<string>): T[] {
  const fresh = list.filter((m) => !seen.has(radioSig(m)));
  seen.clear();
  for (const m of list) seen.add(radioSig(m));
  return fresh;
}
