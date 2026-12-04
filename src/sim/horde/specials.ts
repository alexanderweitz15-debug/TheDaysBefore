// Special zombie types (GDD 8 types 5-15, 18): spawn setup, death effects (toxic cloud, parasite jump, samples),
// acid spit, and the per-second behaviour (spores, mycelium nests and fruiting bodies, contaminated ground and
// water, puppeteer aura, sewer trips). Every zombie is visited once per second (slot stagger), only active types
// act. Allocation-free.
import { TICK_RATE } from '../../core/loop';
import { KEY_SITES, TERRAIN } from '../../core/types/map';
import { ENVIRONMENT, SEWER } from '../../data/pathogens/families';
import { SPECIAL_BEHAVIOUR } from '../../data/zombies/types';
import { damageUnit, infectMember } from '../combat/unit-damage';
import { infectCivilian } from '../infection/attack';
import { HZ_GAS, HZ_GROUND, HZ_MYCELIUM, HZ_SPORES, waterworksSecured } from '../infection/hazards';
import { sewerTrip } from '../infection/sewer';
import { onMutantSpawn } from '../mutation/mutation';
import type { SimState } from '../state';
import { SS_DONE } from '../structures/kinds';
import {
  spawnZombie,
  TYPE_ACTIVE,
  TYPE_ATTACK_TICKS,
  TYPE_RANGED,
  TYPE_SAMPLE,
  TYPE_SPEC,
  ZF_ROOTED,
  ZT_BLOATER,
  ZT_FRUITING_BODY,
  ZT_HOST,
  ZT_MYCELIUM,
  ZT_PLAGUE_HOST,
  ZT_PUPPETEER,
  ZT_SPORE_CARRIER,
} from './zombie-traits';

const SEC = TICK_RATE;
const WATERWORKS = KEY_SITES.indexOf('waterworks');

/** New zombie i of `type`: periodic timers, carried mutations. */
export function onSpawnSpecial(s: SimState, i: number, type: number): void {
  if (TYPE_ACTIVE[type]) {
    const spec = TYPE_SPEC[type];
    // Stagger the first burst by slot so a wave does not puff in sync.
    const every = spec?.sporeIntervalS ? spec.sporeIntervalS * SEC : SEC;
    s.zt.nextAt[i] = s.tick + 1 + (i % every);
    s.specialsLive = true;
    s.markExtended();
    if (type === ZT_PUPPETEER) {
      const z = s.zombies;
      s.hazards.aura(z.posX[i] as number, z.posY[i] as number, spec?.auraM ?? 0, s.tick + 2 * SEC);
    }
  }
  if (s.mutation.activeMask !== 0) onMutantSpawn(s, i);
}

/** Death of zombie i (before its slot is released). */
export function onDeathSpecial(s: SimState, i: number, type: number): void {
  const z = s.zombies;
  const x = z.posX[i] as number;
  const y = z.posY[i] as number;
  if (type === ZT_BLOATER) {
    s.hazards.emit(HZ_GAS, x, y, TYPE_SPEC[type]?.deathCloudM ?? 0, ENVIRONMENT.bloaterCloud);
    s.codex.unlock(s, 'gas');
  } else if (type === ZT_HOST) {
    parasiteJump(s, x, y, TYPE_SPEC[type]?.jumpRadiusM ?? 0);
  }
  if (TYPE_SAMPLE[type] && s.mission.active) s.research.dropSample(s, x, y);
}

/** Host death: the parasite jumps onto the nearest healthy human within r (civilian first, else a squad). */
function parasiteJump(s: SimState, x: number, y: number, r: number): void {
  const h = s.civilianHash;
  const c = s.civilians;
  let best = -1;
  let bestD = r * r;
  for (let gy = h.coord(y - r); gy <= h.coord(y + r); gy++) {
    for (let gx = h.coord(x - r); gx <= h.coord(x + r); gx++) {
      const g = gy * h.side + gx;
      for (let k = h.start[g] as number; k < (h.start[g + 1] as number); k++) {
        const j = h.items[k] as number;
        if (!c.alive[j] || (s.ct.turnTick[j] as number) >= 0) continue;
        const dx = (c.posX[j] as number) - x;
        const dy = (c.posY[j] as number) - y;
        const d = dx * dx + dy * dy;
        if (d <= bestD && (best < 0 || d < bestD || j < best)) {
          best = j;
          bestD = d;
        }
      }
    }
  }
  if (best >= 0) {
    infectCivilian(s, best);
    return;
  }
  const p = s.units.pool;
  for (let u = 0; u < p.highWater; u++) {
    if (!p.alive[u] || (s.units.garrison[u] as number) >= 0) continue;
    const dx = (p.posX[u] as number) - x;
    const dy = (p.posY[u] as number) - y;
    if (dx * dx + dy * dy <= r * r + 4) {
      infectMember(s, u);
      return;
    }
  }
}

/**
 * Acid spitter i (cooldown ready): spits at its squad target within range, else at a structure ahead within range
 * (corrodes armor). Returns true if it spat.
 */
export function spit(s: SimState, i: number, meleeReach2: number): boolean {
  const z = s.zombies;
  const type = z.kind[i] as number;
  const range = TYPE_RANGED[type] as number;
  const x = z.posX[i] as number;
  const y = z.posY[i] as number;
  const ut = s.zt.unitTarget[i] as number;
  const p = s.units.pool;
  if (ut >= 0 && p.alive[ut] && (s.units.garrison[ut] as number) < 0) {
    const dx = (p.posX[ut] as number) - x;
    const dy = (p.posY[ut] as number) - y;
    const d2 = dx * dx + dy * dy;
    if (d2 > meleeReach2 && d2 <= range * range) {
      s.zt.cooldown[i] = (TYPE_ATTACK_TICKS[type] as number) - 1;
      damageUnit(s, ut, SPECIAL_BEHAVIOUR.acidDamage, true);
      return true;
    }
    return false;
  }
  // Otherwise the nearest finished structure within range.
  if (s.structures.highWater === 0) return false;
  const S = s.structures;
  const n = s.n;
  const cm = s.cellM;
  const r2 = range * range;
  const x0 = Math.max(0, Math.floor((x - range) / cm));
  const x1 = Math.min(n - 1, Math.floor((x + range) / cm));
  const y0 = Math.max(0, Math.floor((y - range) / cm));
  const y1 = Math.min(n - 1, Math.floor((y + range) / cm));
  let best = -1;
  let bestD = r2;
  for (let gy = y0; gy <= y1; gy++) {
    const dy = (gy + 0.5) * cm - y;
    for (let gx = x0; gx <= x1; gx++) {
      const k = s.structAt[gy * n + gx] as number;
      if (k < 0 || S.state[k] !== SS_DONE) continue;
      const dx = (gx + 0.5) * cm - x;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        best = k;
        bestD = d;
      }
    }
  }
  if (best < 0) return false;
  s.zt.cooldown[i] = (TYPE_ATTACK_TICKS[type] as number) - 1;
  if (!s.research.acidProof)
    S.corrosion[best] = Math.min(
      SPECIAL_BEHAVIOUR.maxCorrosion,
      (S.corrosion[best] as number) + (TYPE_SPEC[type]?.armorCorrosion ?? 0),
    );
  s.markExtended();
  S.damage(s, best, SPECIAL_BEHAVIOUR.acidStructureDamage, s.tick);
  return true;
}

/** Plague host at (x, y) touches the river or the waterworks: raises the water contamination. */
function touchWater(s: SimState, x: number, y: number): void {
  const n = s.n;
  const c0 = s.cellOf(x, y);
  const cx = c0 % n;
  const cy = (c0 - cx) / n;
  const B = s.map.buildings;
  const ww = s.hazards.waterworks.length > 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const xx = cx + dx;
      const yy = cy + dy;
      if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
      const c = yy * n + xx;
      let hit = s.map.terrain[c] === TERRAIN.water;
      if (!hit && ww) {
        const b = s.map.buildingId[c] as number;
        hit = b >= 0 && B.keySite[b] === WATERWORKS && !waterworksSecured(s);
      }
      if (hit) {
        s.hazards.water = Math.min(1, s.hazards.water + ENVIRONMENT.water.perContactPerS);
        return;
      }
    }
  }
}

/** GDD 4 step 6/12: per-second behaviour of the special types. */
export function updateSpecials(s: SimState, tick: number): void {
  if (!s.specialsLive) return;
  const z = s.zombies;
  const zt = s.zt;
  const h = s.hazards;
  const E = ENVIRONMENT;
  for (let i = tick % SEC; i < z.highWater; i += SEC) {
    if (!z.alive[i]) continue;
    const type = z.kind[i] as number;
    if (!TYPE_ACTIVE[type] || (zt.nextAt[i] as number) > tick) continue;
    const spec = TYPE_SPEC[type];
    if (!spec) continue;
    const x = z.posX[i] as number;
    const y = z.posY[i] as number;
    if (type === ZT_SPORE_CARRIER || type === ZT_FRUITING_BODY) {
      // Weather: rain carries spores further, cold stops emission, heat dries them, night boosts (GDD 7).
      const amount =
        (type === ZT_SPORE_CARRIER ? E.sporeAmount.sporeCarrier : E.sporeAmount.fruitingBody) *
        s.env.sporeEmission;
      h.emit(HZ_SPORES, x, y, (spec.sporeRadiusM ?? 0) * s.env.sporeRange, amount);
      s.codex.unlock(s, 'spores');
      zt.nextAt[i] = tick + (spec.sporeIntervalS ?? 1) * SEC;
    } else if (type === ZT_MYCELIUM) {
      zt.nextAt[i] = tick + SEC;
      nest(s, i, x, y);
    } else if (type === ZT_PLAGUE_HOST) {
      zt.nextAt[i] = tick + SEC;
      h.emit(HZ_GROUND, x, y, E.ground.radiusM, E.ground.perHostPerS);
      s.codex.unlock(s, 'contamination');
      touchWater(s, x, y);
    } else if (type === ZT_PUPPETEER) {
      zt.nextAt[i] = tick + SEC;
      h.aura(x, y, spec.auraM ?? 0, tick + 2 * SEC);
    } else if (spec.usesSewer) {
      zt.nextAt[i] = tick + SEC;
      if ((z.target[i] as number) < 0 && (zt.unitTarget[i] as number) < 0 && sewerTrip(s, i))
        zt.nextAt[i] = tick + SEWER.hopCooldownS * SEC;
    }
  }
}

/** Mycelium grower: roots into a nest after nestAfterS without a target; nests spread mycelium and grow fruits. */
function nest(s: SimState, i: number, x: number, y: number): void {
  const zt = s.zt;
  const z = s.zombies;
  const spec = TYPE_SPEC[ZT_MYCELIUM];
  const E = ENVIRONMENT;
  if (!((zt.flags[i] as number) & ZF_ROOTED)) {
    const idle = (z.target[i] as number) < 0 && (zt.unitTarget[i] as number) < 0;
    zt.counter[i] = idle ? (zt.counter[i] as number) + 1 : 0;
    if ((zt.counter[i] as number) < (spec?.nestAfterS ?? 0)) return;
    zt.flags[i] = (zt.flags[i] as number) | ZF_ROOTED;
    zt.speedMul[i] = 0;
    zt.counter[i] = 0;
    // First fruit after one interval: nextAt doubles as per-second timer, the fruit clock runs on the counter.
  }
  s.hazards.emit(HZ_MYCELIUM, x, y, E.mycelium.radiusM, E.mycelium.growPerS);
  const age = (zt.counter[i] as number) + 1;
  zt.counter[i] = age;
  const every = E.nest.fruitEveryS;
  if (age % every === 0 && age / every <= E.nest.maxFruits) spawnZombie(s, x + 4, y, ZT_FRUITING_BODY);
}
