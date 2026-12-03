import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../../core/loop';
import { STRANDED } from '../../data/scoring';
import { removeUnit } from '../combat/unit-damage';
import { missionWorld, run, SEED, send } from '../economy/test-fixtures';
import { killZombie, spawnZombie, ZT_WALKER } from '../horde/zombie-traits';
import { removeCivilian } from '../infection/attack';
import { finishStructure } from '../structures/structure-system';
import { type CityWorld, CityWorld as World } from '../world';
import { humansReachable, strandedProgress, updateStranded } from './stranded';

// On the SEED small map the corner [0, 100] x [0, 100] m is open ground (combat/test-fixtures OPEN).
const BOX = { x0: 3, y0: 3, x1: 22, y1: 22 } as const; // cells, ring included
const RICH = { money: 1_000_000, material: 100_000, personnel: 10_000 };

function outbreakWorld(): CityWorld {
  const w = missionWorld({
    classicStart: true,
    startResources: RICH,
    victory: { kinds: ['hold'], all: false },
  });
  send(w, { playerId: 0, type: 'TriggerOutbreak', payload: {} });
  run(w, 1);
  expect(w.s.outbreak.started).toBe(true);
  // No infection outside the test setup.
  const s = w.s;
  for (let i = 0; i < s.zombies.highWater; i++) if (s.zombies.alive[i]) killZombie(s, i);
  for (let j = 0; j < s.civilians.highWater; j++)
    if (s.civilians.alive[j] && (s.ct.turnTick[j] as number) >= 0) removeCivilian(s, j);
  for (let k = 0; k < s.corpses.pool.highWater; k++) s.corpses.riseTick[k] = -1;
  return w;
}

const inBox = (w: CityWorld, x: number, y: number): boolean => {
  const c = w.s.cellM;
  return x >= BOX.x0 * c && y >= BOX.y0 * c && x < (BOX.x1 + 1) * c && y < (BOX.y1 + 1) * c;
};

/** Clears humans from the box and fills its inside with walkers. */
function hordeInBox(w: CityWorld, count: number): number[] {
  const s = w.s;
  for (let j = 0; j < s.civilians.highWater; j++)
    if (s.civilians.alive[j] && inBox(w, s.civilians.posX[j] as number, s.civilians.posY[j] as number))
      removeCivilian(s, j);
  const p = s.units.pool;
  for (let u = 0; u < p.highWater; u++)
    if (p.alive[u] && inBox(w, p.posX[u] as number, p.posY[u] as number)) removeUnit(s, u);
  s.civiliansDirty = true;
  const out: number[] = [];
  const mid = ((BOX.x0 + BOX.x1 + 1) / 2) * s.cellM;
  for (let k = 0; k < count; k++) out.push(spawnZombie(s, mid, mid, ZT_WALKER));
  return out;
}

/** Turns the ring of BOX into water. */
function moat(w: CityWorld): void {
  const s = w.s;
  const n = s.n;
  for (let y = BOX.y0; y <= BOX.y1; y++)
    for (let x = BOX.x0; x <= BOX.x1; x++) {
      if (x !== BOX.x0 && x !== BOX.x1 && y !== BOX.y0 && y !== BOX.y1) continue;
      const c = y * n + x;
      for (const a of [s.terrainWalk, s.walkable, s.civWalk, s.zombieWalk]) a[c] = 0;
    }
  s.reach.rebuild();
  s.goals.forceRestart = true;
}

/** Runs until the outcome is set or `ticks` pass; returns the tick of the outcome or -1. */
function runUntilOutcome(w: CityWorld, ticks: number): number {
  for (let k = 0; k < ticks; k++) {
    run(w, 1);
    if (w.mission().outcome) return w.s.tick;
  }
  return -1;
}

describe('stranded victory', () => {
  it('a horde on an island cut off by water dies after holdS without harm: victory, no risers', () => {
    const w = outbreakWorld();
    moat(w);
    const horde = hordeInBox(w, 40);
    expect(horde.every((i) => i >= 0)).toBe(true);
    const s = w.s;
    expect(humansReachable(s)).toBe(false);
    const start = s.tick;
    const end = runUntilOutcome(w, (STRANDED.holdS + 5) * TICK_RATE);
    expect(w.mission().outcome).toMatchObject({ result: 'victory', reason: 'stranded' });
    // First stranded check plus the hold time, rounded up to the next check.
    expect(end - start).toBeGreaterThanOrEqual(STRANDED.holdS * TICK_RATE);
    expect(end - start).toBeLessThanOrEqual((STRANDED.holdS + 2) * TICK_RATE);
    expect(s.zombies.count).toBe(0);
    for (let k = 0; k < s.corpses.pool.highWater; k++)
      if (s.corpses.pool.alive[k]) expect(s.corpses.riseTick[k]).toBe(-1);
    expect(w.debrief()?.moments.map((m) => m.key)).toContain('zombiesStranded');
    run(w, 10 * TICK_RATE);
    expect(s.zombies.count).toBe(0);
  });

  it('harm to a human restarts the hold time', () => {
    const w = outbreakWorld();
    moat(w);
    hordeInBox(w, 10);
    run(w, (STRANDED.holdS - 5) * TICK_RATE);
    expect(w.mission().outcome).toBeNull();
    const s = w.s;
    expect(s.result.strandedSince).toBeGreaterThanOrEqual(0);
    // A soldier hit somewhere else (by anything a zombie does) counts as harm.
    s.result.lastHarm = s.tick;
    run(w, 10 * TICK_RATE);
    expect(w.mission().outcome).toBeNull();
    expect(runUntilOutcome(w, (STRANDED.holdS + 2) * TICK_RATE)).toBeGreaterThan(0);
    expect(w.mission().outcome).toMatchObject({ reason: 'stranded' });
  });

  it('a wall between horde and humans is breakable: no victory, the horde presses against it', () => {
    const w = outbreakWorld();
    const s = w.s;
    const c = s.cellM;
    const a = (BOX.x0 + 0.5) * c;
    const b = (BOX.x1 + 0.5) * c;
    hordeInBox(w, 40);
    send(w, {
      playerId: 0,
      type: 'PlaceWallPerimeter',
      payload: { points: [a, a, b, a, b, b, a, b], kind: 'wall' },
    });
    const S = s.structures;
    let walls = 0;
    for (let i = 0; i < S.highWater; i++)
      if (S.alive[i]) {
        finishStructure(s, i, s.tick);
        walls++;
      }
    expect(walls).toBeGreaterThan(8);
    expect(humansReachable(s)).toBe(true);
    expect(runUntilOutcome(w, (STRANDED.holdS + 10) * TICK_RATE)).toBe(-1);
    expect(s.result.strandedSince).toBe(-1);
    // Some wall segment takes pressure damage.
    let damaged = false;
    for (let i = 0; i < S.highWater; i++)
      if (S.alive[i] && (S.hp[i] as number) < (S.maxHp[i] as number)) damaged = true;
    expect(damaged).toBe(true);
  });

  it('without any living human there is no stranded state and no victory', () => {
    const w = outbreakWorld();
    const s = w.s;
    hordeInBox(w, 10);
    for (let j = 0; j < s.civilians.highWater; j++) if (s.civilians.alive[j]) removeCivilian(s, j);
    const p = s.units.pool;
    for (let u = 0; u < p.highWater; u++) if (p.alive[u]) removeUnit(s, u);
    s.civiliansDirty = true;
    s.result.lastHarm = -1;
    s.result.strandedSince = 0;
    updateStranded(s, STRANDED.checkEveryTicks * 100);
    expect(s.result.strandedSince).toBe(-1);
    expect(strandedProgress(s, STRANDED.checkEveryTicks * 100 + STRANDED.holdS * TICK_RATE * 10)).toBe(0);
    // Non-unlosable: total loss is the population defeat, never a stranded victory.
    run(w, (STRANDED.holdS + 5) * TICK_RATE);
    expect(w.mission().outcome).toMatchObject({ result: 'defeat', reason: 'populationLost' });
    expect(s.result.strandedSince).toBe(-1);
  });

  it('free mode never ends by stranding', () => {
    const w = new World(SEED, { size: 'small' });
    send(w, { playerId: 0, type: 'StartOutbreak', payload: { x: 1000, y: 1000, family: 'viral' } });
    run(w, 1);
    const s = w.s;
    for (let i = 0; i < s.zombies.highWater; i++) if (s.zombies.alive[i]) killZombie(s, i);
    moat(w);
    hordeInBox(w, 5);
    run(w, (STRANDED.holdS + 5) * TICK_RATE);
    expect(s.zombies.count).toBe(5);
    expect(s.result.ended).toBe(false);
  });
});
