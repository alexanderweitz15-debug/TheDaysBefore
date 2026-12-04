// Fire harms everyone in it (GDD 5 Feuer, GDD 8 rule 6): once per second zombies, civilians and squads standing in a
// burning fire cell take damage (dps per agent kind from FIRE.damagePerS) and corpses there burn up (no rising).
// Zombies take it as fire damage, so armor, family weakness and mutations apply. Garrisoned squads are safe: their
// building is evicted when it ignites. Fixed slot order, no allocations.
import { TICK_RATE } from '../../core/loop';
import { UNIT_TYPE_ORDER } from '../../data/units/present';
import { FIRE } from '../../data/weather';
import { hitZombie } from '../combat/explosion';
import { damageUnit } from '../combat/unit-damage';
import { killCivilian } from '../infection/attack';
import { DT_FIRE } from '../mutation/mutation';
import type { SimState } from '../state';
import { FIRE_PHASE, updateFires } from './fires';

/** Share of the fire damage each squad type takes (1 - protection). */
const UNIT_TAKES = Float32Array.from(UNIT_TYPE_ORDER, (t) => 1 - (FIRE.unitProtection[t] ?? 0));

/** Fires step of the world: spread, then damage. */
export function fireStep(s: SimState, tick: number): void {
  updateFires(s, tick);
  if (tick % TICK_RATE !== FIRE_PHASE) return;
  const F = s.fires;
  if (F.bCount === 0 && F.gCount === 0) return;
  const fire = F.fire;
  const D = FIRE.damagePerS;
  // Zombies (a kill frees the slot; nothing below depends on it).
  const z = s.zombies;
  for (let j = 0; j < z.highWater; j++) {
    if (!z.alive[j] || !fire[F.cellAt(z.posX[j] as number, z.posY[j] as number)]) continue;
    hitZombie(s, j, D.zombie, DT_FIRE, -1);
  }
  const c = s.civilians;
  for (let j = 0; j < c.highWater; j++) {
    if (!c.alive[j] || !fire[F.cellAt(c.posX[j] as number, c.posY[j] as number)]) continue;
    const hp = (c.hp[j] as number) - D.civilian;
    c.hp[j] = hp;
    s.ct.panic[j] = 1;
    if (hp <= 0) killCivilian(s, j, false);
  }
  const U = s.units;
  const p = U.pool;
  for (let u = 0; u < p.highWater; u++) {
    if (!p.alive[u] || (U.garrison[u] as number) >= 0) continue;
    if (!fire[F.cellAt(p.posX[u] as number, p.posY[u] as number)]) continue;
    const take = UNIT_TAKES[p.kind[u] as number] as number;
    if (take > 0) damageUnit(s, u, D.unitMember * take * (U.members[u] as number), false);
  }
  // Corpses, including those the fire just made.
  const k = s.corpses.pool;
  if (k.count === 0) return;
  for (let i = 0; i < k.highWater; i++)
    if (k.alive[i] && fire[F.cellAt(k.posX[i] as number, k.posY[i] as number)]) k.release(i);
}
