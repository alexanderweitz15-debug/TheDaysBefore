// Counter comparison (GDD 17 M6: every family has a different best counter). Headless scenario shared by
// counters.test.ts and bench/counters.ts. Same map, same spot, same horde per family and seed; one regiment mix per
// candidate, bought for the same money (PlaceRegiment + UpgradeRegiment, all holding the same spot).
//
// Score (zombie equivalents, normalised to the budget):
//   score = (kills - left - 2 x losses - 2 x infected - 2 x breakthroughs) x BUDGET / spent
//   kills          zombies killed after setup
//   left           zombies alive at the end (horde not destroyed, fruiting bodies grown from corpses)
//   losses         soldiers lost (killed or turned)
//   infected       civilians infected + soldiers infected (bites, parasite jumps, spores, ground)
//   breakthroughs  distinct zombies that came within breachM of the civilians behind the post
// Ammo is topped up every second (supplied position), so the weapons, not the magazines, decide.
// Test harness only (not imported by the game).
import type { PathogenFamily, RegimentTypeId } from '../../core/commands';
import { TICK_RATE } from '../../core/loop';
import { createRng, deriveSeed } from '../../core/rng';
import type { ScenarioDef } from '../../core/types/mission';
import { ZOMBIE_TYPES, type ZombieType } from '../../core/types/zones';
import { FAMILIES } from '../../data/pathogens/families';
import { VIRAL } from '../../data/pathogens/viral';
import { REGIMENTS } from '../../data/regiments';
import { ANIMALS } from '../../data/zombies/types';
import { killZombie, spawnZombie } from '../horde/zombie-traits';
import { initCivilian } from '../infection/attack';
import { ANGLE_UNITS, cosU, sinU } from '../math/trig';
import { setupMutation } from '../mutation/mutation';
import type { SimState } from '../state';
import { CityWorld } from '../world';
import { UT_AMMO } from './units';

export type CounterFamily = Exclude<PathogenFamily, 'nanotech'>;
export type CounterMix = RegimentTypeId | 'mixed';

export const COUNTER_FAMILIES: readonly CounterFamily[] = [
  'viral',
  'bacterial',
  'fungal',
  'parasitic',
  'chemical',
];
export const COUNTER_MIXES: readonly CounterMix[] = [
  'machineGuns',
  'flamers',
  'cbrn',
  'snipers',
  'mortars',
  'garrison',
  'engineers',
  'mixed',
];
/** Target counters (DECISIONS 2026-12-03 Konter-Ziele je Familie). */
export const COUNTER_TARGET: Record<CounterFamily, CounterMix> = {
  viral: 'machineGuns',
  bacterial: 'cbrn',
  fungal: 'flamers',
  parasitic: 'engineers',
  chemical: 'mortars',
};
export const COUNTER_SEEDS = [101, 202] as const;
const MIXED: readonly RegimentTypeId[] = ['garrison', 'machineGuns', 'snipers', 'mortars', 'flamers', 'cbrn'];

/** Scenario: SEED 31337 small map. Post in the north of the park, civilians behind it, horde on open ground south. */
export const COUNTER_SCENARIO = {
  mapSeed: 31337,
  budget: 4350,
  post: { x: 264, y: 206 },
  rear: { x: 264, y: 168 },
  civilians: 30,
  /** Horde centre (jittered by the seed) and spread. */
  horde: { x: 264, y: 356, jitterM: 16, spreadM: 22 },
  /** Humans-type zombies; specials at the full maturity factor (GDD 8: up to twice as many after 20 min). */
  hordeSize: 2700,
  animals: 180,
  /** The horde arrives in this many equal waves, waveEveryS apart. */
  waves: 6,
  waveEveryS: 20,
  breachM: 20,
  /**
   * Sewer families (parasitic, DECISIONS 2026-12-04): the humans-type horde comes up through the open manholes within
   * reachM of the post (split evenly; with all of them sealed it stays below), animals come overland. Waves start
   * at firstWaveS. Every mix gets sealReserve money on top (only engineers use it, SealManhole cost); what is used
   * counts as spent.
   */
  sewer: {
    families: ['parasitic'] as readonly CounterFamily[],
    reachM: 130,
    firstWaveS: 120,
    sealReserve: 600,
  },
  /** Upper limit; runs end early once the horde or all humans are gone. */
  durationS: 600,
  weights: { left: 1, losses: 2, infected: 2, breakthroughs: 2 },
} as const;

export interface CounterResult {
  family: CounterFamily;
  mix: CounterMix;
  seed: number;
  spent: number;
  squads: number;
  kills: number;
  losses: number;
  infected: number;
  breakthroughs: number;
  /** Zombies alive at the end. */
  left: number;
  /** Active mutations (bit mask over MUTATIONS) at the end. */
  mutations: number;
  score: number;
}

/** Acceptance: the target mix beats every other mix by at least this share of the runner-up's score. */
export const COUNTER_MIN_MARGIN = 0.1;

/** Sorted by score (best first) and the margin of the best over the second: (best - second) / |second|. */
export function rankCounters(rows: readonly CounterResult[]): { sorted: CounterResult[]; margin: number } {
  const sorted = [...rows].sort((a, b) => b.score - a.score);
  const a = sorted[0]?.score ?? 0;
  const b = sorted[1]?.score ?? 0;
  return { sorted, margin: (a - b) / Math.max(1, Math.abs(b)) };
}

const typeIndex = (t: ZombieType): number => ZOMBIE_TYPES.indexOf(t);
const ANIMAL_TYPES = new Set(Object.values(ANIMALS.mix).flatMap((m) => Object.keys(m)));

/** Integer counts for `total` by weights (largest remainder, ties by order). */
function apportion(weights: [ZombieType, number][], total: number): [ZombieType, number][] {
  const sum = weights.reduce((a, [, w]) => a + w, 0);
  const raw = weights.map(([t, w]) => [t, (w / sum) * total] as [ZombieType, number]);
  const out = raw.map(([t, v]) => [t, Math.floor(v)] as [ZombieType, number]);
  let rest = total - out.reduce((a, [, v]) => a + v, 0);
  const order = raw
    .map(([, v], i) => [v - Math.floor(v), i] as [number, number])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (rest-- <= 0) break;
    (out[i] as [ZombieType, number])[1]++;
  }
  return out.filter(([, v]) => v > 0);
}

/** Horde of the family: turn table with specials at the full maturity factor, plus the family's animals. */
export function counterHorde(family: CounterFamily): [ZombieType, number][] {
  const base = family === 'viral' ? 'walker' : (Object.keys(FAMILIES[family].turnWeights)[0] as ZombieType);
  const m = VIRAL.maturityMaxFactor;
  const w = Object.entries(FAMILIES[family].turnWeights) as [ZombieType, number][];
  const total = w.reduce((a, [, v]) => a + v, 0);
  const shifted = w.map(([t, v]) => [t, t === base ? 0 : v * m] as [ZombieType, number]);
  const special = shifted.reduce((a, [, v]) => a + v, 0);
  const weights = shifted.map(
    ([t, v]) => [t, t === base ? Math.max(0, total - special) : v] as [ZombieType, number],
  );
  const animals = Object.entries(ANIMALS.mix[family]) as [ZombieType, number][];
  return [...apportion(weights, COUNTER_SCENARIO.hordeSize), ...apportion(animals, COUNTER_SCENARIO.animals)];
}

/** Regiment purchases for `mix` within the budget (mixed: one of each type first, then evenly upgraded). */
export function counterPurchases(mix: CounterMix, budget = COUNTER_SCENARIO.budget): RegimentTypeId[][] {
  const regs: { type: RegimentTypeId; level: number }[] = [];
  let money = budget;
  const types = mix === 'mixed' ? MIXED : [mix];
  // Mixed: one regiment of each type first.
  if (mix === 'mixed')
    for (const t of MIXED) {
      const c = REGIMENTS[t].cost[0]?.money ?? 0;
      if (c > money) break;
      money -= c;
      regs.push({ type: t, level: 1 });
    }
  // Upgrade the lowest regiment first (mixed: evenly), else buy a new one.
  for (let guard = 0; guard < 64; guard++) {
    let best = -1;
    for (let k = 0; k < regs.length; k++) {
      const r = regs[k] as { type: RegimentTypeId; level: number };
      const c = r.level < 4 ? (REGIMENTS[r.type].cost[r.level]?.money ?? Infinity) : Infinity;
      if (c > money) continue;
      if (best < 0 || r.level < (regs[best]?.level ?? 0)) best = k;
    }
    if (best >= 0) {
      const r = regs[best] as { type: RegimentTypeId; level: number };
      money -= REGIMENTS[r.type].cost[r.level]?.money ?? 0;
      r.level++;
      continue;
    }
    const t = types[regs.length % types.length] as RegimentTypeId;
    const c = REGIMENTS[t].cost[0]?.money ?? Infinity;
    if (c > money) break;
    money -= c;
    regs.push({ type: t, level: 1 });
  }
  return regs.map((r) => Array.from({ length: r.level }, () => r.type));
}

export interface CounterOptions {
  /** Mutating horde as in a normal-difficulty mission (off by default: the comparison measures the weapons). */
  mutation?: boolean;
  /** Overrides COUNTER_SCENARIO.durationS (seconds). */
  durationS?: number;
  /** Called after every tick (debugging, tests). */
  trace?: (w: CityWorld, t: number) => void;
}

/** Corpses that will still rise (fungal fruiting bodies). */
function risersPending(s: SimState): boolean {
  const p = s.corpses.pool;
  for (let k = 0; k < p.highWater; k++) if (p.alive[k] && (s.corpses.riseTick[k] as number) >= 0) return true;
  return false;
}

export function runCounter(
  family: CounterFamily,
  mix: CounterMix,
  seed: number,
  opts: CounterOptions = {},
): CounterResult {
  const C = COUNTER_SCENARIO;
  const w = new CityWorld(C.mapSeed, { size: 'small', startBudget: C.budget });
  const s = w.s;
  // No residents; the sim stream comes from the scenario seed.
  for (let i = 0; i < s.civilians.highWater; i++) {
    if (!s.civilians.alive[i]) continue;
    const c = s.civilians.cell[i] as number;
    s.civilianCells[c] = (s.civilianCells[c] as number) - 1;
    s.civilians.release(i);
  }
  s.civiliansDirty = true;
  s.rng.setState(createRng(deriveSeed(seed, 1)).getState());
  const layout = createRng(deriveSeed(seed, 2));
  const hx = C.horde.x + (layout.nextFloat() * 2 - 1) * C.horde.jitterM;
  const hy = C.horde.y + (layout.nextFloat() * 2 - 1) * C.horde.jitterM;
  const cmd = { playerId: 0, tick: 0 };

  // Family: outbreak at the horde (gas leak, sewer seed, weaknesses); patient zero is not part of the horde.
  w.applyCommand({ ...cmd, type: 'StartOutbreak', payload: { x: hx, y: hy, family } } as never);
  killZombie(s, s.outbreak.pzSlot);
  if (opts.mutation) setupMutation(s, { difficulty: 'normal' } as ScenarioDef);

  // Defenders.
  let spent = 0;
  for (const levels of counterPurchases(mix)) {
    const type = levels[0] as RegimentTypeId;
    const before = s.counters.budget;
    w.applyCommand({
      ...cmd,
      type: 'PlaceRegiment',
      payload: { regimentType: type, target: { x: C.post.x, y: C.post.y }, mode: 'hold' },
    });
    const regs = w.mission().regiments;
    const id = regs[regs.length - 1]?.id as number;
    for (let l = 1; l < levels.length; l++)
      w.applyCommand({ ...cmd, type: 'UpgradeRegiment', payload: { regimentId: id } });
    spent += before - s.counters.budget;
  }

  const viaSewer = C.sewer.families.includes(family);
  if (viaSewer) s.counters.budget += C.sewer.sealReserve;
  const budget0 = s.counters.budget;

  // Civilians behind the post.
  const civ = s.placeAround(s.civilians, s.civilianCells, 4, C.rear.x, C.rear.y, C.civilians);
  for (let k = 0; k < civ; k++) initCivilian(s, s.placed[k] as number);
  s.civiliansDirty = true;

  // Horde in waves, each with the full family composition.
  const horde = counterHorde(family);
  const exits = new Int32Array(Math.max(1, s.sewer.count));
  const wave = (): void => {
    // Sewer: open manholes within reach of the post.
    let ne = 0;
    if (viaSewer) {
      const sw = s.map.sewer;
      const r2 = C.sewer.reachM * C.sewer.reachM;
      for (let m = 0; m < s.sewer.count; m++) {
        const dx = (sw.x[m] as number) - C.post.x;
        const dy = (sw.y[m] as number) - C.post.y;
        if (s.sewer.open(m) && dx * dx + dy * dy <= r2) exits[ne++] = m;
      }
    }
    for (const [type, count] of horde) {
      const t = typeIndex(type);
      const animal = ANIMAL_TYPES.has(type);
      if (viaSewer && !animal && ne === 0) continue;
      const n = Math.round(count / C.waves);
      for (let k = 0; k < n; k++) {
        const a = layout.nextInt(0, ANGLE_UNITS);
        const r = Math.sqrt(layout.nextFloat()) * C.horde.spreadM;
        let x = hx;
        let y = hy;
        if (viaSewer && !animal) {
          const m = exits[k % ne] as number;
          x = s.map.sewer.x[m] as number;
          y = s.map.sewer.y[m] as number;
        }
        spawnZombie(s, x + cosU(a) * r, y + sinU(a) * r, t);
      }
    }
  };

  const kills0 = s.counters.zombiesKilled;
  const lost0 = s.counters.soldiersLost;
  const inf0 = s.stats.infections + s.stats.soldierInfections;
  const z = s.zombies;
  const seen = new Uint8Array(z.capacity);
  let breakthroughs = 0;
  const b2 = C.breachM * C.breachM;
  const squads = s.units.count;
  const firstWave = viaSewer ? C.sewer.firstWaveS * TICK_RATE : 0;
  const lastWave = firstWave + (C.waves - 1) * C.waveEveryS * TICK_RATE;
  const ticks = (opts.durationS ?? C.durationS) * TICK_RATE;
  for (let t = 0; t < ticks; t++) {
    if (t >= firstWave && (t - firstWave) % (C.waveEveryS * TICK_RATE) === 0 && t <= lastWave) wave();
    // Nothing left to decide: the horde is dead, or no human is left (mutation runs keep going for the evaluation).
    if (
      t > lastWave &&
      !opts.mutation &&
      ((z.count === 0 && !risersPending(s)) || (s.units.count === 0 && s.civilians.count === 0))
    )
      break;
    w.step(s.tick + 1);
    opts.trace?.(w, t);
    // Supply as in a mission with a full ammo stock: magazines are topped up every second.
    if (t % TICK_RATE === 0) {
      const p = s.units.pool;
      for (let u = 0; u < p.highWater; u++)
        if (p.alive[u]) s.units.ammo[u] = UT_AMMO[p.kind[u] as number] as number;
    }
    for (let i = 0; i < z.highWater; i++) {
      if (!z.alive[i]) {
        seen[i] = 0;
        continue;
      }
      if (seen[i]) continue;
      const dx = (z.posX[i] as number) - C.rear.x;
      const dy = (z.posY[i] as number) - C.rear.y;
      if (dx * dx + dy * dy > b2) continue;
      seen[i] = 1;
      breakthroughs++;
    }
  }
  spent += budget0 - s.counters.budget;
  const kills = s.counters.zombiesKilled - kills0;
  const losses = s.counters.soldiersLost - lost0;
  const infected = s.stats.infections + s.stats.soldierInfections - inf0;
  const W = C.weights;
  const raw =
    kills - W.left * z.count - W.losses * losses - W.infected * infected - W.breakthroughs * breakthroughs;
  return {
    family,
    mix,
    seed,
    spent,
    squads,
    kills,
    losses,
    infected,
    breakthroughs,
    left: z.count,
    mutations: s.mutation.activeMask,
    score: spent > 0 ? (raw * C.budget) / spent : raw,
  };
}
