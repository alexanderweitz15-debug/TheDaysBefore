// Area damage (shells, mines, charges; GDD 9 Kollateral): zombies, civilians and own squads within the radius take
// damage with linear falloff. Civilians killed by own weapons count as collateral kills and cost nearby squads morale.

import { DAMAGE_TYPES } from '../../core/types/research';
import { ENVIRONMENT } from '../../data/pathogens/families';
import { ARMOR_PENETRATION, MORTAR, UNIT_BEHAVIOUR, UNIT_ENVIRONMENT } from '../../data/units/present';
import { blastBuildings, igniteArea } from '../environment/fires';
import {
  killZombie,
  TF_GAS_IMMUNE,
  TYPE_ARMOR,
  TYPE_FLAGS,
  TYPE_HIT_CAP,
  TYPE_SMALL_ARMS_ARMOR,
} from '../horde/zombie-traits';
import { killCivilian } from '../infection/attack';
import { HZ_GAS, HZ_GROUND, HZ_MYCELIUM, HZ_SPORES } from '../infection/hazards';
import { DT_FIRE, DT_GAS, DT_SMALL_ARMS, MUT_TAKEN, NDT } from '../mutation/mutation';
import { GRID_COLLATERAL } from '../outcome/recorder';
import type { SimState } from '../state';
import { FX } from './fx';
import { creditKill, damageUnit, loseMorale } from './unit-damage';
import { UT_SNIPER } from './units';

/** Armor penetration per damage type index (DAMAGE_TYPES order). */
export const DT_PEN = Float32Array.from(DAMAGE_TYPES, (t) => ARMOR_PENETRATION[t]);
export const DT_INDEX = Object.fromEntries(DAMAGE_TYPES.map((t, i) => [t, i])) as Record<
  (typeof DAMAGE_TYPES)[number],
  number
>;

/**
 * Damage to zombie j of damage type `dt` (DAMAGE_TYPES index) after armor, family weakness and mutations; single
 * hits on a larva swarm kill at most one larva; gas-immune types (gas wraith) take no gas damage. Kills credit unit
 * `owner` (-1 none). Returns true if it died.
 */
export function hitZombie(
  s: SimState,
  j: number,
  damage: number,
  dt: number,
  owner: number,
  area = false,
  mine = false,
): boolean {
  const z = s.zombies;
  const k = z.kind[j] as number;
  if (dt === DT_GAS && (TYPE_FLAGS[k] as number) & TF_GAS_IMMUNE) return false;
  let d = damage * (s.dmgFactor[dt] as number) * (MUT_TAKEN[(s.zt.mut[j] as number) * NDT + dt] as number);
  const cap = TYPE_HIT_CAP[k] as number;
  if (cap > 0 && !area && d > cap) d = cap;
  const armor =
    (TYPE_ARMOR[k] as number) * (DT_PEN[dt] as number) +
    (dt === DT_SMALL_ARMS ? (TYPE_SMALL_ARMS_ARMOR[k] as number) : 0);
  const eff = d * (1 - armor);
  const hp = (z.hp[j] as number) - eff;
  z.hp[j] = hp;
  if (s.mutation.enabled) s.mutation.record(dt, Math.max(eff, 0));
  if (owner >= 0 && s.codex.enabled) s.codex.encounter(s, k);
  if (hp > 0) return false;
  s.fx.push(FX.death, z.posX[j] as number, z.posY[j] as number, 0);
  if (s.mutation.enabled) s.mutation.kill(mine, owner >= 0 && s.units.pool.kind[owner] === UT_SNIPER);
  killZombie(s, j);
  creditKill(s, owner);
  return true;
}

export interface BlastOptions {
  /** Damage type (DAMAGE_TYPES index). */
  dt: number;
  /** Mine blast (mutation trigger). */
  mine?: boolean;
  /** Unit slot credited with kills, -1 none. */
  owner: number;
  /** Structure slot that is the source (charge) and excluded from structure damage, -1 none. */
  source: number;
  /** Destroy structures in the radius (charges). */
  structures: boolean;
  /** Crowd shielding: with more zombies in the radius than this, each takes damage x cap / count (0 = no cap). */
  cap?: number;
}

export function explode(
  s: SimState,
  x: number,
  y: number,
  r: number,
  damage: number,
  fxType: number,
  o: BlastOptions,
): void {
  const fo = MORTAR.blastFalloff;
  const r2 = r * r;
  const cm = s.cellM;
  areaDamage(s, x, y, r, damage, o.dt, o.owner, o.cap ?? 0, o.mine === true);
  // Civilians (8 m hash, rebuilt every few ticks).
  const h = s.civilianHash;
  const cv = s.civilians;
  const hx0 = h.coord(x - r - cm);
  const hx1 = h.coord(x + r + cm);
  const hy0 = h.coord(y - r - cm);
  const hy1 = h.coord(y + r + cm);
  let collateral = 0;
  for (let gy = hy0; gy <= hy1; gy++) {
    for (let gx = hx0; gx <= hx1; gx++) {
      const c = gy * h.side + gx;
      const end = h.start[c + 1] as number;
      for (let k = h.start[c] as number; k < end; k++) {
        const j = h.items[k] as number;
        if (!cv.alive[j]) continue;
        const dx = (cv.posX[j] as number) - x;
        const dy = (cv.posY[j] as number) - y;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const hp = (cv.hp[j] as number) - damage * (1 - (fo * Math.sqrt(d2)) / r);
        cv.hp[j] = hp;
        s.ct.panic[j] = 1;
        if (hp > 0) continue;
        s.fx.push(FX.death, cv.posX[j] as number, cv.posY[j] as number, 0);
        killCivilian(s, j, false);
        s.counters.collateralKills++;
        s.stats.mark(GRID_COLLATERAL, x, y);
        if (s.stats.collateralTick < 0) s.stats.collateralTick = s.tick;
        collateral++;
      }
    }
  }
  // Own squads (few; linear scan).
  const U = s.units;
  const p = U.pool;
  const rr = r + UNIT_BEHAVIOUR.squadRadiusM;
  const mr = UNIT_BEHAVIOUR.collateralMoraleRadiusM;
  for (let u = 0; u < p.highWater; u++) {
    if (!p.alive[u]) continue;
    const dx = (p.posX[u] as number) - x;
    const dy = (p.posY[u] as number) - y;
    const d2 = dx * dx + dy * dy;
    if (collateral > 0 && (d2 <= mr * mr || u === o.owner))
      loseMorale(s, u, collateral * UNIT_BEHAVIOUR.moraleLossPerCollateral);
    if (d2 > rr * rr) continue;
    damageUnit(s, u, damage * (1 - (fo * Math.min(r, Math.sqrt(d2))) / r), false);
  }
  if (o.structures) s.structures.blast(s, x, y, r, o.source);
  // Buildings in reach are damaged and may catch fire; fire shells set the ground alight (GDD 5).
  blastBuildings(s, x, y, r);
  if (o.dt === DT_FIRE) igniteArea(s, x, y, r);
  s.fx.push(fxType, x, y, r);
  s.noise.emit(x, y, MORTAR.explosionNoise, MORTAR.explosionNoiseRadiusM);
}

/**
 * Zombies within r of (x, y) take `damage` of type dt with blast falloff (full at the point of impact). Crowd
 * shielding: with more than `cap` zombies in the radius (cap > 0) each takes damage x cap / count.
 */
function areaDamage(
  s: SimState,
  x: number,
  y: number,
  r: number,
  damage: number,
  dt: number,
  owner: number,
  cap: number,
  mine = false,
): void {
  const r2 = r * r;
  const n = s.n;
  const cm = s.cellM;
  const zb = s.zombieBuckets;
  const z = s.zombies;
  // One cell margin for movement since the buckets were built.
  const x0 = Math.max(0, Math.floor((x - r) / cm) - 1);
  const x1 = Math.min(n - 1, Math.floor((x + r) / cm) + 1);
  const y0 = Math.max(0, Math.floor((y - r) / cm) - 1);
  const y1 = Math.min(n - 1, Math.floor((y + r) / cm) + 1);
  let share = 1;
  if (cap > 0) {
    let count = 0;
    for (let gy = y0; gy <= y1; gy++) {
      for (let gx = x0; gx <= x1; gx++) {
        const c = gy * n + gx;
        const end = zb.start[c + 1] as number;
        for (let k = zb.start[c] as number; k < end; k++) {
          const j = zb.items[k] as number;
          if (!z.alive[j]) continue;
          const dx = (z.posX[j] as number) - x;
          const dy = (z.posY[j] as number) - y;
          if (dx * dx + dy * dy <= r2) count++;
        }
      }
    }
    if (count > cap) share = cap / count;
  }
  for (let gy = y0; gy <= y1; gy++) {
    for (let gx = x0; gx <= x1; gx++) {
      const c = gy * n + gx;
      const end = zb.start[c + 1] as number;
      for (let k = zb.start[c] as number; k < end; k++) {
        const j = zb.items[k] as number;
        if (!z.alive[j]) continue;
        const dx = (z.posX[j] as number) - x;
        const dy = (z.posY[j] as number) - y;
        const d2 = dx * dx + dy * dy;
        if (d2 > r2) continue;
        const d = damage * share * (1 - (MORTAR.blastFalloff * Math.sqrt(d2)) / r);
        hitZombie(s, j, d, dt, owner, true, mine);
      }
    }
  }
}

/**
 * Incendiary hit (GDD 9 Brandmunition): fire damage with blast falloff to zombies within r, burns corpses (they do not
 * rise) and removes spores, mycelium and contaminated ground in the area.
 */
export function burnArea(
  s: SimState,
  x: number,
  y: number,
  r: number,
  damage: number,
  owner: number,
  cap = 0,
): void {
  areaDamage(s, x, y, r, damage, DT_FIRE, owner, cap);
  const r2 = r * r;
  const p = s.corpses.pool;
  if (p.count > 0) {
    for (let k = 0; k < p.highWater; k++) {
      if (!p.alive[k]) continue;
      const dx = (p.posX[k] as number) - x;
      const dy = (p.posY[k] as number) - y;
      if (dx * dx + dy * dy <= r2) p.release(k);
    }
  }
  s.hazards.clear(BURN_LAYERS, x, y, r, ENVIRONMENT.burnClear);
  // The hit keeps burning as a ground fire (or sets a building alight).
  igniteArea(s, x, y, r);
  s.fx.push(FX.fire, x, y, r);
}
const BURN_LAYERS = (1 << HZ_SPORES) | (1 << HZ_MYCELIUM) | (1 << HZ_GROUND);

/**
 * CBRN decontamination spray (GDD 8 bakteriell: Dekontamination; GDD 9 ABC-Abwehr): gas/chemical damage with blast
 * falloff to zombies within r (family weakness decides how much it hurts) and removes spores, gas and contaminated
 * ground in the area.
 */
export function sprayArea(
  s: SimState,
  x: number,
  y: number,
  r: number,
  damage: number,
  owner: number,
  cap = 0,
): void {
  areaDamage(s, x, y, r, damage, DT_GAS, owner, cap);
  s.hazards.clear(SPRAY_LAYERS, x, y, r, UNIT_ENVIRONMENT.cbrnSprayClear);
}
const SPRAY_LAYERS = (1 << HZ_SPORES) | (1 << HZ_GAS) | (1 << HZ_GROUND);
