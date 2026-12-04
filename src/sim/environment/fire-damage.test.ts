// M7 fire damage (GDD 5 Feuer, GDD 8 rule 6): burning cells hurt zombies, civilians and squads, burn corpses; burning
// economy buildings idle, ruins lose their repurposing. Fixed seed (SEED map), direct fireStep calls on tick % 20 = 5.
import { describe, expect, it } from 'vitest';
import { FIRE } from '../../data/weather';
import { emptyWorld, SEED, unitAt, zombieAt } from '../combat/test-fixtures';
import { R } from '../economy/economy';
import { buildingIn, missionWorld, passes, send } from '../economy/test-fixtures';
import type { SimState } from '../state';
import { placeCivilians } from '../world-setup';
import { fireStep } from './fire-damage';
import { BS_BURNING, BS_RUIN, igniteBuilding, igniteGround } from './fires';

const TICK = 25;

/** Centre (m) of an open-ground fire cell inside the open test area. */
function groundCell(s: SimState): { x: number; y: number; c: number } {
  const F = s.fires;
  F.prepare(s);
  for (let gy = 2; gy < 11; gy++)
    for (let gx = 2; gx < 11; gx++) {
      const c = gy * F.side + gx;
      if (F.cellKind[c] === 1) return { x: (gx + 0.5) * F.cellM, y: (gy + 0.5) * F.cellM, c };
    }
  throw new Error('no open ground');
}

describe('fire damage', () => {
  it('seed is the shared test map', () => {
    expect(SEED).toBe(31337);
  });

  it('a zombie in a burning cell takes damage, one outside does not', () => {
    const w = emptyWorld();
    const s = w.s;
    const g = groundCell(s);
    const inside = zombieAt(w, g.x, g.y);
    const outside = zombieAt(w, g.x + 40, g.y + 40);
    const hp0 = s.zombies.hp[inside] as number;
    igniteGround(s, g.c, FIRE.groundBurnS);
    fireStep(s, TICK);
    expect(s.zombies.hp[inside] as number).toBeLessThan(hp0);
    expect(s.zombies.hp[outside]).toBe(hp0);
    // Low on hit points it burns to death in the next second.
    s.zombies.hp[inside] = 0.1;
    fireStep(s, TICK + 20);
    expect(s.zombies.alive[inside]).toBe(0);
  });

  it('a civilian in a burning cell is hurt and dies', () => {
    const w = emptyWorld();
    const s = w.s;
    const g = groundCell(s);
    expect(placeCivilians(s, g.x, g.y, 1, 10_000)).toBe(1);
    let j = -1;
    for (let i = 0; i < s.civilians.highWater; i++) if (s.civilians.alive[i]) j = i;
    s.civilians.posX[j] = g.x;
    s.civilians.posY[j] = g.y;
    const hp0 = s.civilians.hp[j] as number;
    const dead0 = w.counters.civiliansDead;
    igniteGround(s, g.c, FIRE.groundBurnS);
    fireStep(s, TICK);
    expect(s.civilians.hp[j] as number).toBeCloseTo(hp0 - FIRE.damagePerS.civilian, 3);
    expect(s.ct.panic[j]).toBe(1);
    for (let sec = 1; s.civilians.alive[j] && sec < 20; sec++) fireStep(s, TICK + 20 * sec);
    expect(s.civilians.alive[j]).toBe(0);
    expect(w.counters.civiliansDead).toBe(dead0 + 1);
  });

  it('a squad in a burning cell loses hit points per member', () => {
    const w = emptyWorld();
    const s = w.s;
    const g = groundCell(s);
    const u = unitAt(w, 'infantry', g.x, g.y);
    const hp0 = s.units.pool.hp[u] as number;
    const m = s.units.members[u] as number;
    igniteGround(s, g.c, FIRE.groundBurnS);
    fireStep(s, TICK);
    expect(s.units.pool.hp[u] as number).toBeCloseTo(hp0 - FIRE.damagePerS.unitMember * m, 3);
  });

  it('the incendiary squad works in fire gear and takes no fire damage', () => {
    const w = emptyWorld();
    const s = w.s;
    const g = groundCell(s);
    const u = unitAt(w, 'incendiary', g.x, g.y);
    const hp0 = s.units.pool.hp[u] as number;
    igniteGround(s, g.c, FIRE.groundBurnS);
    fireStep(s, TICK);
    expect(s.units.pool.hp[u]).toBe(hp0);
  });

  it('a corpse in a burning cell burns up and cannot rise', () => {
    const w = emptyWorld();
    const s = w.s;
    const g = groundCell(s);
    s.corpses.add(g.x, g.y, 0, s.tick + 10_000);
    s.corpses.add(g.x + 40, g.y + 40, 0, s.tick + 10_000);
    igniteGround(s, g.c, FIRE.groundBurnS);
    fireStep(s, TICK);
    expect(s.corpses.count).toBe(1);
    // A civilian dying in the fire leaves a corpse that burns in the same second.
    placeCivilians(s, g.x, g.y, 1, 10_000);
    let j = -1;
    for (let i = 0; i < s.civilians.highWater; i++) if (s.civilians.alive[i]) j = i;
    s.civilians.posX[j] = g.x;
    s.civilians.posY[j] = g.y;
    s.civilians.hp[j] = 1;
    fireStep(s, TICK + 20);
    expect(s.civilians.alive[j]).toBe(0);
    expect(s.corpses.count).toBe(1);
  });

  it('a burning economy building produces nothing', () => {
    const w = missionWorld();
    const b = buildingIn(w, 'harbor');
    send(w, { playerId: 0, type: 'RepurposeBuilding', payload: { buildingId: b, kind: 'scrapyard' } });
    send(w, { playerId: 0, type: 'AssignWorkers', payload: { workers: 100, conscripts: 0, helpers: 0 } });
    passes(w, 40);
    const e = w.s.eco;
    const m0 = e.amount[R.material] as number;
    passes(w, 10);
    const gain = (e.amount[R.material] as number) - m0;
    expect(gain).toBeGreaterThan(0);
    expect(igniteBuilding(w.s, b, false)).toBe(true);
    const m1 = e.amount[R.material] as number;
    passes(w, 10);
    expect(w.s.fires.bState[b]).toBe(BS_BURNING);
    expect(e.amount[R.material] as number).toBeLessThanOrEqual(m1 + 1e-9);
    // A new repurposing of a burning building is refused.
    send(w, { playerId: 0, type: 'RepurposeBuilding', payload: { buildingId: b, kind: 'warehouse' } });
    expect(w.s.eco.slotOf[b]).toBeGreaterThanOrEqual(0);
    expect(w.s.eco.slotOf[b]).not.toBe(w.s.eco.hq);
  });

  it('a ruin loses its repurposing', () => {
    const w = missionWorld();
    const s = w.s;
    const b = buildingIn(w, 'harbor');
    send(w, { playerId: 0, type: 'RepurposeBuilding', payload: { buildingId: b, kind: 'scrapyard' } });
    expect(s.eco.slotOf[b]).toBeGreaterThanOrEqual(0);
    expect(igniteBuilding(s, b, false)).toBe(true);
    s.fires.bFuel[b] = 1;
    fireStep(s, TICK);
    expect(s.fires.bState[b]).toBe(BS_RUIN);
    passes(w, 2);
    expect(s.eco.slotOf[b]).toBe(-1);
    expect(w.mission().buildings.some((x) => x.buildingId === b)).toBe(false);
    // The HQ stays.
    expect(w.mission().buildings.some((x) => x.kind === 'hq')).toBe(true);
    send(w, { playerId: 0, type: 'RepurposeBuilding', payload: { buildingId: b, kind: 'scrapyard' } });
    expect(s.eco.slotOf[b]).toBe(-1);
  });
});
