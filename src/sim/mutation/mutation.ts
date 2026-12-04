// Mutating horde (GDD 8 Mutierende Horde): damage per type, mine kills, sniper kills and wall contact are summed in
// 30 s buckets over the last 3 minutes. Every 30 s a share above the threshold raises the pressure of its
// mutation; at full pressure the mutation activates (up to maxActive by difficulty): new zombies and 25 % of the
// existing ones carry it. Effects: damage taken per type, speed, HP, mine avoidance, climbing, swarm cover.
// Missions only (free mode keeps the M5 behaviour).
import { TICK_RATE } from '../../core/loop';
import type { ScenarioDef } from '../../core/types/mission';
import { DAMAGE_TYPES, MUTATIONS, type MutationId } from '../../core/types/research';
import { MUTATION_RULES, MUTATION_SPECS } from '../../data/mutations';
import { pushRadio, RE } from '../environment/radio';
import { ZF_CLIMB } from '../horde/zombie-traits';
import type { SimState } from '../state';

export const NDT = DAMAGE_TYPES.length;
export const DT_SMALL_ARMS = DAMAGE_TYPES.indexOf('smallArms');
export const DT_EXPLOSIVE = DAMAGE_TYPES.indexOf('explosive');
export const DT_FIRE = DAMAGE_TYPES.indexOf('fire');
export const DT_GAS = DAMAGE_TYPES.indexOf('gas');
/** Channels after the damage types: kills, mine kills, sniper kills, wall samples, wall samples with contact. */
const CH_KILLS = NDT;
const CH_MINE = NDT + 1;
const CH_SNIPER = NDT + 2;
const CH_WALL_SAMPLES = NDT + 3;
const CH_WALL = NDT + 4;
const NCH = NDT + 5;
const BUCKETS = Math.round(MUTATION_RULES.windowS / MUTATION_RULES.evaluateEveryS);
const EVAL_TICKS = MUTATION_RULES.evaluateEveryS * TICK_RATE;
const NM = MUTATIONS.length;

export const MUT_MINE_SENSE = 1 << MUTATIONS.indexOf('mineSense');
export const MUT_SWARM_SENSE = 1 << MUTATIONS.indexOf('swarmSense');
const SPECS = MUTATIONS.map((id) => MUTATION_SPECS[id]);

/** Damage taken per mutation mask and damage type (product of the carried mutations). */
export const MUT_TAKEN = new Float32Array((1 << NM) * NDT);
for (let mask = 0; mask < 1 << NM; mask++) {
  for (let dt = 0; dt < NDT; dt++) {
    let f = 1;
    for (let m = 0; m < NM; m++) {
      if (!(mask & (1 << m))) continue;
      const sp = SPECS[m];
      if (!sp) continue;
      const id = DAMAGE_TYPES[dt] as keyof typeof sp.damageTaken;
      f *= sp.damageTaken[id] ?? 1;
      if (sp.gasImmune && dt === DT_GAS) f = 0;
    }
    MUT_TAKEN[mask * NDT + dt] = f;
  }
}

const SUM = new Float64Array(NCH);

export class Mutation {
  /** Running in this world (missions). */
  enabled = false;
  maxActive: number = MUTATION_RULES.maxActive.normal;
  readonly buckets = new Float64Array(BUCKETS * NCH);
  bucket = 0;
  readonly pressure = new Float64Array(NM);
  /** Last evaluated shares per mutation trigger (view). */
  readonly share = new Float64Array(NM);
  readonly exposure = new Float64Array(NDT);
  activeMask = 0;
  /** Activation order (mutation index) and tick. */
  readonly order = new Int8Array(NM).fill(-1);
  readonly activeTick = new Int32Array(NM).fill(-1);
  activeCount = 0;

  record(dt: number, amount: number): void {
    if (!this.enabled) return;
    const k = this.bucket * NCH + dt;
    this.buckets[k] = (this.buckets[k] as number) + amount;
  }

  /** A zombie died: owner kind flags for mine and sniper kills. */
  kill(mine: boolean, sniper: boolean): void {
    if (!this.enabled) return;
    const b = this.bucket * NCH;
    this.buckets[b + CH_KILLS] = (this.buckets[b + CH_KILLS] as number) + 1;
    if (mine) this.buckets[b + CH_MINE] = (this.buckets[b + CH_MINE] as number) + 1;
    if (sniper) this.buckets[b + CH_SNIPER] = (this.buckets[b + CH_SNIPER] as number) + 1;
  }

  /** Wall pressure sample: `contact` = zombies press on a wall or barricade. */
  wallSample(contact: boolean): void {
    if (!this.enabled) return;
    const b = this.bucket * NCH;
    this.buckets[b + CH_WALL_SAMPLES] = (this.buckets[b + CH_WALL_SAMPLES] as number) + 1;
    if (contact) this.buckets[b + CH_WALL] = (this.buckets[b + CH_WALL] as number) + 1;
  }

  hashArrays(): ArrayBufferView[] {
    return [
      this.buckets,
      this.pressure,
      this.order,
      this.activeTick,
      Int32Array.of(this.bucket, this.activeMask, this.activeCount, this.maxActive),
    ];
  }
}

export function setupMutation(s: SimState, sc: ScenarioDef): void {
  const m = s.mutation;
  m.enabled = true;
  m.maxActive = MUTATION_RULES.maxActive[sc.difficulty];
}

/** Applies mutation index `m` to zombie i (HP, speed, climbing). */
function carry(s: SimState, i: number, m: number): void {
  const zt = s.zt;
  const bit = 1 << m;
  if ((zt.mut[i] as number) & bit) return;
  zt.mut[i] = (zt.mut[i] as number) | bit;
  const sp = SPECS[m];
  if (!sp) return;
  if (sp.hpFactor) s.zombies.hp[i] = (s.zombies.hp[i] as number) * sp.hpFactor;
  if (sp.speedFactor) zt.speedMul[i] = (zt.speedMul[i] as number) * sp.speedFactor;
  if (sp.climbShare && s.rng.nextFloat() < sp.climbShare) zt.flags[i] = (zt.flags[i] as number) | ZF_CLIMB;
}

/** A new zombie carries every active mutation. */
export function onMutantSpawn(s: SimState, i: number): void {
  const mask = s.mutation.activeMask;
  for (let m = 0; m < NM; m++) if (mask & (1 << m)) carry(s, i, m);
}

function activate(s: SimState, m: number, tick: number): void {
  const M = s.mutation;
  M.activeMask |= 1 << m;
  M.order[M.activeCount] = m;
  M.activeTick[m] = tick;
  M.activeCount++;
  const z = s.zombies;
  for (let i = 0; i < z.highWater; i++)
    if (z.alive[i] && s.rng.nextFloat() < MUTATION_RULES.existingShare) carry(s, i, m);
  s.codex.unlock(s, MUTATIONS[m] as MutationId);
  pushRadio(s, RE.mutation, s.sizeM / 2, s.sizeM / 2, m);
}

/** Every evaluateEveryS: shares over the window, pressure, activation; then the oldest bucket is reused. */
export function updateMutation(s: SimState, tick: number): void {
  const M = s.mutation;
  if (!M.enabled || tick === 0 || tick % EVAL_TICKS !== 0) return;
  const sum = SUM;
  sum.fill(0);
  for (let b = 0; b < BUCKETS; b++)
    for (let c = 0; c < NCH; c++) sum[c] = (sum[c] as number) + (M.buckets[b * NCH + c] as number);
  let dmg = 0;
  for (let dt = 0; dt < NDT; dt++) dmg += sum[dt] as number;
  for (let dt = 0; dt < NDT; dt++) M.exposure[dt] = dmg > 0 ? (sum[dt] as number) / dmg : 0;
  const kills = sum[CH_KILLS] as number;
  const walls = sum[CH_WALL_SAMPLES] as number;
  for (let m = 0; m < NM; m++) {
    const sp = SPECS[m];
    if (!sp) continue;
    const t = sp.trigger;
    const share =
      t === 'mineKills'
        ? kills > 0
          ? (sum[CH_MINE] as number) / kills
          : 0
        : t === 'sniperKills'
          ? kills > 0
            ? (sum[CH_SNIPER] as number) / kills
            : 0
          : t === 'wallContact'
            ? walls > 0
              ? (sum[CH_WALL] as number) / walls
              : 0
            : (M.exposure[DAMAGE_TYPES.indexOf(t)] as number);
    M.share[m] = share;
    if (M.activeMask & (1 << m) || share <= MUTATION_RULES.shareThreshold) continue;
    M.pressure[m] = Math.min(1, (M.pressure[m] as number) + MUTATION_RULES.pressurePerEvaluation * share);
    s.markExtended();
    s.codex.unlock(s, 'mutationSystem');
    if ((M.pressure[m] as number) >= 1 && M.activeCount < M.maxActive) activate(s, m, tick);
  }
  M.bucket = (M.bucket + 1) % BUCKETS;
  M.buckets.fill(0, M.bucket * NCH, (M.bucket + 1) * NCH);
}
