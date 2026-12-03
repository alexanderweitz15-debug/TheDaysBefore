import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../../core/loop';
import { emptyWorld, run, send, unitAt } from '../combat/test-fixtures';
import type { CityWorld } from '../world';
import { DIR_NONE } from './flow-field';
import { spawnZombie, ZT_WALKER } from './zombie-traits';

// Decision 2026-12-03: zombies always hunt the nearest reachable human through one field; walls are breakable,
// water and buildings separate. SEED small map: [0, 100] x [0, 100] m is open ground.

function horde(w: CityWorld, x: number, y: number, count: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < count; k++) out.push(spawnZombie(w.s, x, y, ZT_WALKER));
  return out;
}

/** Turns the columns x0..x1 (whole map height) into water. */
function river(w: CityWorld, x0: number, x1: number): void {
  const s = w.s;
  for (let y = 0; y < s.n; y++)
    for (let x = x0; x <= x1; x++)
      for (const a of [s.terrainWalk, s.walkable, s.civWalk, s.zombieWalk]) a[y * s.n + x] = 0;
  s.reach.rebuild();
  s.goals.forceRestart = true;
}

describe('zombie hunting field', () => {
  it('zombies far from every human never stand still: all close in on the nearest reachable human', () => {
    const w = emptyWorld();
    const s = w.s;
    // A lone squad 250 m away, out of sight (25 m) and out of its own range.
    const u = unitAt(w, 'infantry', 300, 50);
    expect(u).toBeGreaterThanOrEqual(0);
    const zs = horde(w, 50, 50, 30);
    // The world starts with a field to the centre (no humans yet); the next evaluation seeds the squad.
    s.goals.forceRestart = true;
    run(w, 3 * TICK_RATE);
    expect(s.flow.busy).toBe(false);
    const label = s.reach.label;
    expect(label[s.units.pool.cell[u] as number]).toBe(label[s.zombies.cell[zs[0] as number] as number]);
    const before = zs.map((i) => s.flow.dist[s.zombies.cell[i] as number] as number);
    for (const i of zs) expect(s.flow.dirs[s.zombies.cell[i] as number]).not.toBe(DIR_NONE);
    run(w, 30 * TICK_RATE);
    // Field distance: 2 units per 4 m; walkers make 0.9 m/s, so 30 s are about 13 units. Every one gains >= 5.
    zs.forEach((i, k) => {
      expect(s.zombies.alive[i]).toBe(1);
      expect(
        (before[k] as number) - (s.flow.dist[s.zombies.cell[i] as number] as number),
      ).toBeGreaterThanOrEqual(5);
    });
  });

  it('a human in sight across water is ignored; the horde follows the field to a reachable one', () => {
    const w = emptyWorld();
    const s = w.s;
    // Water from x = 60 to 68 m over the whole map; the squad 210 m south on this side is reachable.
    river(w, 15, 16);
    send(w, { playerId: 0, type: 'DebugSpawn', payload: { x: 75, y: 40, count: 1, kind: 'civilian' } });
    const across = s.placed[0] as number;
    const reachable = unitAt(w, 'infantry', 30, 250);
    expect(reachable).toBeGreaterThanOrEqual(0);
    const zs = horde(w, 50, 40, 5);
    s.goals.forceRestart = true;
    const label = s.reach.label;
    const own = label[s.zombies.cell[zs[0] as number] as number];
    expect(label[s.civilians.cell[across] as number]).not.toBe(own);
    expect(label[s.units.pool.cell[reachable] as number]).toBe(own);
    for (let k = 0; k < 30 * TICK_RATE; k++) {
      run(w, 1);
      for (const i of zs) expect(s.zombies.target[i]).not.toBe(across);
    }
    // Heading south towards the reachable squad, not pressed against the shore.
    for (const i of zs) {
      expect(s.zombies.posY[i] as number).toBeGreaterThan(55);
      expect(s.zombies.posX[i] as number).toBeLessThan(60);
    }
  });

  it('the field leads through finished walls (breakable), not around them', () => {
    const w = emptyWorld();
    const s = w.s;
    const u = unitAt(w, 'infantry', 300, 50);
    expect(u).toBeGreaterThanOrEqual(0);
    // Gate cells and wall cells block zombies but stay in the field.
    const n = s.n;
    for (let y = 0; y < n; y++) s.zombieWalk[y * n + 40] = 0;
    s.goals.forceRestart = true;
    run(w, 3 * TICK_RATE);
    expect(s.flow.dirs[12 * n + 30]).not.toBe(DIR_NONE);
    expect(s.flow.dist[12 * n + 30]).toBeLessThan(0x7fffffff);
  });
});
