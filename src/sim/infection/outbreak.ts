// Outbreak state (GDD 8): pathogen family, patient zero, early-kill slowdown, maturity and the transformation
// tables of all families. Viral keeps its M2 code path (same draws, same sums), the others use FAMILIES.

import type { PathogenFamily } from '../../core/commands';
import { TICK_RATE } from '../../core/loop';
import type { Rng } from '../../core/rng';
import { ZOMBIE_TYPES, type ZombieType } from '../../core/types/zones';
import { FAMILIES, FAMILY_ORDER, type FamilySpec } from '../../data/pathogens/families';
import { PATIENT_ZERO, VIRAL } from '../../data/pathogens/viral';
import { ZT_COLOSSUS, ZT_FRUITING_BODY, ZT_SCREAMER, ZT_SPRINTER, ZT_WALKER } from '../horde/zombie-traits';

/** Pathogen family index (FAMILY_ORDER). */
export const FAMILY_VIRAL = 0;

/** Simulated family for a scenario/command family (nanotech arrives in M10 and runs as viral until then). */
export function familyIndexOf(f: PathogenFamily): number {
  const i = FAMILY_ORDER.indexOf(f);
  return i < 0 || f === 'nanotech' ? FAMILY_VIRAL : i;
}

export function familySpec(index: number): FamilySpec {
  const name = FAMILY_ORDER[index] ?? 'viral';
  return name === 'nanotech' ? FAMILIES.viral : FAMILIES[name];
}

interface TurnTable {
  types: Int32Array;
  weights: Float64Array;
  /** Index of the base type (largest weight): absorbs the maturity shift. */
  base: number;
}

const TURN: TurnTable[] = FAMILY_ORDER.map((_, f) => {
  const w = familySpec(f).turnWeights;
  const names = Object.keys(w) as ZombieType[];
  const types = Int32Array.from(names, (n) => ZOMBIE_TYPES.indexOf(n));
  const weights = Float64Array.from(names, (n) => w[n] as number);
  let base = 0;
  for (let k = 1; k < weights.length; k++) if ((weights[k] as number) > (weights[base] as number)) base = k;
  return { types, weights, base };
});

export class Outbreak {
  /** Start tick, -1 before the outbreak. */
  startTick = -1;
  familyIndex = FAMILY_VIRAL;
  /** Slot of patient zero while alive, else -1. */
  pzSlot = -1;
  /** Spread is slowed until this tick (patient zero killed early). */
  slowUntil = -1;
  /** Outbreak site (meters), for environment sources. */
  x = 0;
  y = 0;
  /** Multiplier on the infection chance from research (antibiotics). */
  infectFactor = 1;
  /** Tick at which the infected animals appear (missions), -1 if none are due. */
  animalsAt = -1;
  /** Multiplier on the infection chance from the weather (bacterial: heat). */
  envFactor = 1;

  get started(): boolean {
    return this.startTick >= 0;
  }

  get spec(): FamilySpec {
    return familySpec(this.familyIndex);
  }

  setFamily(f: PathogenFamily): void {
    if (!this.started) this.familyIndex = familyIndexOf(f);
  }

  onZombieKilled(slot: number, tick: number): void {
    if (slot !== this.pzSlot) return;
    this.pzSlot = -1;
    if (tick - this.startTick <= PATIENT_ZERO.earlyKillWindowS * TICK_RATE)
      this.slowUntil = tick + PATIENT_ZERO.slowdownDurationS * TICK_RATE;
  }

  /** Infection chance per hit at `tick`. */
  infectChance(tick: number): number {
    if (this.familyIndex === FAMILY_VIRAL && this.infectFactor === 1 && this.envFactor === 1)
      return tick < this.slowUntil
        ? VIRAL.infectChance * PATIENT_ZERO.slowdownInfectFactor
        : VIRAL.infectChance;
    const c = this.spec.infectChance * this.infectFactor * this.envFactor;
    return tick < this.slowUntil ? c * PATIENT_ZERO.slowdownInfectFactor : c;
  }

  /** Special-type multiplier: 1 at the start, maturityMaxFactor after maturityFullS. */
  maturity(tick: number): number {
    if (!this.started) return 1;
    const f = Math.min(1, (tick - this.startTick) / (VIRAL.maturityFullS * TICK_RATE));
    return 1 + (VIRAL.maturityMaxFactor - 1) * f;
  }

  /** Zombie type for a turning human or rising corpse (transformation table scaled by maturity). */
  pickType(rng: Rng, tick: number): number {
    if (this.familyIndex !== FAMILY_VIRAL) return this.pickFamilyType(rng, tick);
    const m = this.maturity(tick);
    const w = VIRAL.turnWeights;
    const sprinter = w.sprinter * m;
    const screamer = w.screamer * m;
    const colossus = w.colossus * m;
    const walker = Math.max(
      0,
      w.walker + w.sprinter + w.screamer + w.colossus - sprinter - screamer - colossus,
    );
    const r = rng.nextFloat() * (walker + sprinter + screamer + colossus);
    if (r < walker) return ZT_WALKER;
    if (r < walker + sprinter) return ZT_SPRINTER;
    if (r < walker + sprinter + screamer) return ZT_SCREAMER;
    return ZT_COLOSSUS;
  }

  private pickFamilyType(rng: Rng, tick: number): number {
    const t = TURN[this.familyIndex] as TurnTable;
    const m = this.maturity(tick);
    let total = 0;
    let shifted = 0;
    for (let k = 0; k < t.weights.length; k++) {
      total += t.weights[k] as number;
      if (k !== t.base) shifted += (t.weights[k] as number) * m;
    }
    const baseW = Math.max(0, total - shifted);
    let r = rng.nextFloat() * (baseW + shifted);
    for (let k = 0; k < t.weights.length; k++) {
      const w = k === t.base ? baseW : (t.weights[k] as number) * m;
      if (r < w) return t.types[k] as number;
      r -= w;
    }
    return t.types[t.base] as number;
  }

  /** Type of a rising corpse of family `family` (fungal corpses grow fruiting bodies). */
  corpseType(rng: Rng, tick: number, family: number): number {
    if (familySpec(family).corpseBecomes === 'fruitingBody') return ZT_FRUITING_BODY;
    return this.pickType(rng, tick);
  }

  incubationTicks(rng: Rng): number {
    if (this.familyIndex === FAMILY_VIRAL) {
      const lo = VIRAL.incubationMinS * TICK_RATE;
      return lo + Math.floor(rng.nextFloat() * (VIRAL.incubationMaxS * TICK_RATE - lo));
    }
    const f = this.spec;
    const lo = f.incubationMinS * TICK_RATE;
    return lo + Math.floor(rng.nextFloat() * (f.incubationMaxS * TICK_RATE - lo));
  }

  /** Rise tick for a fresh corpse, or -1 if it stays down. */
  riseTick(rng: Rng, tick: number): number {
    if (this.familyIndex === FAMILY_VIRAL)
      return rng.nextFloat() < VIRAL.corpseRiseChance ? tick + VIRAL.corpseRiseDelayS * TICK_RATE : -1;
    const f = this.spec;
    if (f.corpseRiseChance <= 0) return -1;
    return rng.nextFloat() < f.corpseRiseChance ? tick + f.corpseRiseDelayS * TICK_RATE : -1;
  }

  /** Rise tick for the corpse of a killed zombie (fungal fruiting bodies), or -1. Draws only if the family allows it. */
  killedRiseTick(rng: Rng, tick: number): number {
    const f = this.spec;
    const c = f.killedCorpseRiseChance ?? 0;
    if (c <= 0) return -1;
    return rng.nextFloat() < c ? tick + f.corpseRiseDelayS * TICK_RATE : -1;
  }

  hashValues(): number[] {
    return [this.startTick, this.familyIndex, this.pzSlot, this.slowUntil];
  }

  /** Extended state (M6), hashed once in use. */
  extHashValues(): number[] {
    return [this.x, this.y, this.infectFactor, this.animalsAt];
  }
}
