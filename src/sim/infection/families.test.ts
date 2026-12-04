// Pathogen families and special types (GDD 8, GDD 7 Umweltwege): one test per rule, fixed seeds.

import { describe, expect, it } from 'vitest';
import { TICK_RATE } from '../../core/loop';
import { TERRAIN } from '../../core/types/map';
import { ZOMBIE_TYPES } from '../../core/types/zones';
import { ENVIRONMENT, FAMILIES, SEWER } from '../../data/pathogens/families';
import { REGIMENTS } from '../../data/regiments';
import { ANIMALS, SPECIAL_TYPES } from '../../data/zombies/types';
import { burnArea, DT_INDEX, hitZombie } from '../combat/explosion';
import { FX } from '../combat/fx';
import { emptyWorld, fxOf, OPEN, pin, run, send, unitAt, zombieAt } from '../combat/test-fixtures';
import { missionWorld } from '../economy/test-fixtures';
import {
  killZombie,
  TYPE_SPEED,
  ZF_ROOTED,
  ZT_ACID_SPITTER,
  ZT_ARMOR_SKIN,
  ZT_BLOATER,
  ZT_CROW,
  ZT_FRUITING_BODY,
  ZT_GAS_WRAITH,
  ZT_HOST,
  ZT_LARVA,
  ZT_MYCELIUM,
  ZT_PLAGUE_HOST,
  ZT_PUPPETEER,
  ZT_RAT,
  ZT_SPORE_CARRIER,
  ZT_WALKER,
} from '../horde/zombie-traits';
import { DT_FIRE, DT_SMALL_ARMS } from '../mutation/mutation';
import { finishStructure } from '../structures/structure-system';
import type { CityWorld } from '../world';
import { placeCivilians } from '../world-setup';
import { initCivilian } from './attack';
import { HZ_GAS, HZ_GROUND, HZ_MYCELIUM, HZ_SPORES } from './hazards';
import { familyIndexOf } from './outbreak';

const CX = 50;
const CY = 50;

/** One civilian at (x, y) without routine movement (dest none); returns its slot. */
function civilianAt(w: CityWorld, x: number, y: number): number {
  const s = w.s;
  if (s.placeAround(s.civilians, s.civilianCells, 6, x, y, 1) !== 1) throw new Error('no room');
  const j = s.placed[0] as number;
  initCivilian(s, j);
  s.civiliansDirty = true;
  return j;
}

/** Finishes every placed structure at once. */
function finishAll(w: CityWorld): void {
  const S = w.s.structures;
  for (let k = 0; k < S.highWater; k++) if (S.alive[k] && S.state[k] === 0) finishStructure(w.s, k, w.s.tick);
}

function totalHp(w: CityWorld): number {
  let hp = 0;
  for (let k = 0; k < w.s.structures.highWater; k++) hp += w.s.structures.hp[k] as number;
  return hp;
}

function outbreak(w: CityWorld, family: string, x = 90, y = 90): void {
  send(w, { playerId: 0, type: 'StartOutbreak', payload: { x, y, family } as never });
}

describe('pathogen families', () => {
  it('uses the family table for infection, incubation and corpses', () => {
    const w = emptyWorld();
    const o = w.s.outbreak;
    o.setFamily('bacterial');
    expect(o.infectChance(0)).toBe(FAMILIES.bacterial.infectChance);
    for (let k = 0; k < 50; k++) {
      const t = o.incubationTicks(w.s.rng);
      expect(t).toBeGreaterThanOrEqual(FAMILIES.bacterial.incubationMinS * TICK_RATE);
      expect(t).toBeLessThan(FAMILIES.bacterial.incubationMaxS * TICK_RATE);
      expect(o.riseTick(w.s.rng, 0)).toBe(-1);
    }
    o.setFamily('fungal');
    expect(o.corpseType(w.s.rng, 0, familyIndexOf('fungal'))).toBe(ZT_FRUITING_BODY);
  });

  it('turns humans by the family table (fungal: spore carriers and mycelium growers)', () => {
    const w = emptyWorld();
    const o = w.s.outbreak;
    o.setFamily('fungal');
    const counts = new Map<number, number>();
    for (let k = 0; k < 4000; k++) {
      const t = o.pickType(w.s.rng, 0);
      counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    expect((counts.get(ZT_WALKER) ?? 0) / 4000).toBeCloseTo(0.6, 1);
    expect((counts.get(ZT_SPORE_CARRIER) ?? 0) / 4000).toBeCloseTo(0.3, 1);
    expect((counts.get(ZT_MYCELIUM) ?? 0) / 4000).toBeCloseTo(0.1, 1);
  });

  it('applies family weaknesses and small-arms armor (armor skin)', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'fungal');
    const a = zombieAt(w, CX, CY, ZT_WALKER);
    const hp0 = s.zombies.hp[a] as number;
    hitZombie(s, a, 10, DT_FIRE, -1);
    expect(hp0 - (s.zombies.hp[a] as number)).toBeCloseTo(10 * (FAMILIES.fungal.weakness.fire ?? 1), 4);
    const b = zombieAt(w, CX, CY, ZT_ARMOR_SKIN);
    const hb = s.zombies.hp[b] as number;
    hitZombie(s, b, 10, DT_SMALL_ARMS, -1);
    expect(hb - (s.zombies.hp[b] as number)).toBeCloseTo(
      10 * (1 - (SPECIAL_TYPES.armorSkin?.smallArmsArmor ?? 0)),
      4,
    );
    const hb2 = s.zombies.hp[b] as number;
    hitZombie(s, b, 10, DT_INDEX.heavyArms, -1);
    expect(hb2 - (s.zombies.hp[b] as number)).toBeCloseTo(10, 4);
  });

  it('caps single hits on a larva swarm at one larva, area damage is not capped', () => {
    const w = emptyWorld();
    const s = w.s;
    const l = zombieAt(w, CX, CY, ZT_LARVA);
    const spec = SPECIAL_TYPES.larvaSwarm;
    const larva = (spec?.hp ?? 0) / (spec?.swarmSize ?? 1);
    hitZombie(s, l, 200, DT_SMALL_ARMS, -1);
    expect(s.zombies.hp[l]).toBeCloseTo((spec?.hp ?? 0) - larva, 4);
    hitZombie(s, l, 200, DT_INDEX.explosive, -1, true);
    expect(s.zombies.alive[l]).toBe(1);
    expect(s.zombies.hp[l]).toBeCloseTo((spec?.hp ?? 0) - larva - 200, 4);
  });
});

describe('special types', () => {
  it('bloater bursts into a toxic cloud that hurts and infects humans', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'bacterial');
    const b = zombieAt(w, CX, CY, ZT_BLOATER);
    const x = s.zombies.posX[b] as number;
    const y = s.zombies.posY[b] as number;
    killZombie(s, b);
    expect(s.hazards.at(HZ_GAS, x, y)).toBeGreaterThan(200);
    const j = civilianAt(w, x, y);
    const hp0 = s.civilians.hp[j] as number;
    run(w, TICK_RATE * 2);
    expect(!s.civilians.alive[j] || (s.civilians.hp[j] as number) < hp0).toBe(true);
  });

  it('host death: the parasite jumps onto the nearest human within 3 m', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'parasitic');
    const h = zombieAt(w, CX, CY, ZT_HOST);
    const j = civilianAt(w, (s.zombies.posX[h] as number) + 1.5, s.zombies.posY[h] as number);
    s.civilianHash.build(s.civilians);
    s.civilianHash.buildCounts();
    killZombie(s, h);
    expect(s.ct.turnTick[j]).toBeGreaterThanOrEqual(0);
  });

  it('spore carrier emits spores; humans in spores get infected; CBRN squads remove them', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'fungal');
    const z = zombieAt(w, CX, CY, ZT_SPORE_CARRIER);
    const civs: number[] = [];
    for (let k = 0; k < 30; k++) civs.push(civilianAt(w, CX + 4, CY));
    for (let t = 0; t < TICK_RATE * 40; t++) {
      pin(w, z, CX, CY);
      run(w, 1);
    }
    expect(s.hazards.at(HZ_SPORES, CX, CY)).toBeGreaterThan(0);
    expect(
      civs.filter((j) => (s.ct.turnTick[j] as number) >= 0 || !s.civilians.alive[j]).length,
    ).toBeGreaterThan(0);
    killZombie(s, z);
    unitAt(w, 'cbrn', CX, CY);
    run(w, TICK_RATE * 3);
    expect(s.hazards.at(HZ_SPORES, CX, CY)).toBe(0);
  });

  it('mycelium grower roots into a nest, spreads mycelium, grows a fruiting body; fire burns it', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'fungal');
    const z = zombieAt(w, CX, CY, ZT_MYCELIUM);
    const nestS = SPECIAL_TYPES.myceliumGrower?.nestAfterS ?? 0;
    run(w, TICK_RATE * (nestS + 2));
    expect((s.zt.flags[z] as number) & ZF_ROOTED).toBe(ZF_ROOTED);
    expect(s.zt.speedMul[z]).toBe(0);
    const x = s.zombies.posX[z] as number;
    const y = s.zombies.posY[z] as number;
    expect(s.hazards.at(HZ_MYCELIUM, x, y)).toBeGreaterThan(0);
    const fruits = () => {
      let k = 0;
      for (let i = 0; i < s.zombies.highWater; i++)
        if (s.zombies.alive[i] && s.zombies.kind[i] === ZT_FRUITING_BODY) k++;
      return k;
    };
    run(w, TICK_RATE * (ENVIRONMENT.nest.fruitEveryS + 1));
    expect(fruits()).toBe(1);
    killZombie(s, z);
    burnArea(s, x, y, ENVIRONMENT.mycelium.radiusM + 8, 0, -1);
    expect(s.hazards.at(HZ_MYCELIUM, x, y)).toBe(0);
  });

  it('incendiary hits burn corpses so they cannot rise', () => {
    const w = emptyWorld();
    const s = w.s;
    s.corpses.add(CX, CY, 0, s.tick + 100);
    burnArea(s, CX, CY, 4, 10, -1);
    expect(s.corpses.count).toBe(0);
  });

  it('burning areas emit fire FX with their radius, not explosions', () => {
    const w = emptyWorld();
    burnArea(w.s, CX, CY, 4, 10, -1);
    expect(fxOf(w, FX.fire)).toEqual([[CX, CY, 4]]);
  });

  it('plague host leaves contaminated ground and contaminates water at the river', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'bacterial');
    const z = zombieAt(w, CX, CY, ZT_PLAGUE_HOST);
    for (let t = 0; t < TICK_RATE * 3; t++) {
      pin(w, z, CX, CY);
      run(w, 1);
    }
    expect(s.hazards.at(HZ_GROUND, CX, CY)).toBeGreaterThan(0);
    // A walkable cell next to water.
    const n = s.n;
    let shore = -1;
    for (let c = 0; c < s.cells && shore < 0; c++) {
      if (!s.zombieWalk[c]) continue;
      const x = c % n;
      if (x > 0 && s.map.terrain[c - 1] === TERRAIN.water) shore = c;
    }
    expect(shore).toBeGreaterThanOrEqual(0);
    const sx = ((shore % n) + 0.5) * s.cellM;
    const sy = (Math.floor(shore / n) + 0.5) * s.cellM;
    for (let t = 0; t < TICK_RATE * 3; t++) {
      pin(w, z, sx, sy);
      run(w, 1);
    }
    expect(s.hazards.water).toBeGreaterThan(0);
  });

  it('contaminated water infects civilians anywhere', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'bacterial');
    placeCivilians(s, 300, 300, 400, 0);
    s.hazards.water = 1;
    run(w, TICK_RATE * 20);
    expect(s.counters.incubating).toBeGreaterThan(0);
  });

  it('acid spitter corrodes the nearest structure in range and damages it', () => {
    const w = emptyWorld();
    const s = w.s;
    send(w, {
      playerId: 0,
      type: 'PlaceStructure',
      payload: { kind: 'wall', points: [60, 20, 60, 80], rotation: 0 },
    });
    finishAll(w);
    const z = zombieAt(w, 50, CY, ZT_ACID_SPITTER);
    const hp0 = totalHp(w);
    for (let t = 0; t < 5; t++) {
      pin(w, z, 50, CY);
      run(w, 1);
    }
    let corroded = 0;
    for (let k = 0; k < s.structures.highWater; k++)
      if ((s.structures.corrosion[k] as number) > 0) corroded++;
    expect(corroded).toBe(1);
    expect(totalHp(w)).toBeLessThan(hp0);
  });

  it('puppeteer aura: mines do not go off; the puppeteer flees from squads', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'parasitic');
    send(w, {
      playerId: 0,
      type: 'PlaceStructure',
      payload: { kind: 'mines', points: [CX, CY], rotation: 0 },
    });
    const m = s.structures.highWater - 1;
    s.structures.state[m] = 1;
    const p = zombieAt(w, CX - 20, CY, ZT_PUPPETEER);
    const z = zombieAt(w, CX, CY, ZT_WALKER);
    for (let t = 0; t < TICK_RATE * 3; t++) {
      pin(w, p, CX - 20, CY);
      pin(w, z, CX, CY);
      run(w, 1);
    }
    expect(s.zombies.alive[z]).toBe(1);
    const u = unitAt(w, 'infantry', CX - 30, CY);
    s.units.fireMode[u] = 1;
    s.zt.unitTarget[p] = u;
    const x0 = s.zombies.posX[p] as number;
    run(w, TICK_RATE);
    expect(s.zombies.posX[p] as number).toBeGreaterThan(x0);
  });

  it('crows fly over walls', () => {
    const w = emptyWorld();
    const s = w.s;
    send(w, {
      playerId: 0,
      type: 'PlaceStructure',
      payload: { kind: 'wall', points: [60, 10, 60, 90], rotation: 0 },
    });
    finishAll(w);
    const c = zombieAt(w, 50, CY, ZT_CROW);
    const v = zombieAt(w, 50, CY + 4, ZT_WALKER);
    const j = civilianAt(w, 75, CY);
    s.ct.turnTick[j] = -1;
    run(w, TICK_RATE * 4);
    expect(s.zombies.posX[c] as number).toBeGreaterThan(60);
    expect(s.zombies.posX[v] as number).toBeLessThan(60);
  });

  it('chemical: the outbreak site leaks gas; humans turning in gas become gas wraiths', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'chemical', CX, CY);
    run(w, TICK_RATE + 1);
    expect(s.hazards.at(HZ_GAS, CX, CY)).toBeGreaterThan(ENVIRONMENT.wraithGasLevel);
    let wraiths = 0;
    for (let k = 0; k < 20; k++) {
      const j = civilianAt(w, CX + 2, CY + 2);
      s.ct.turnTick[j] = s.tick + 1;
      s.counters.incubating++;
    }
    run(w, 2);
    for (let i = 0; i < s.zombies.highWater; i++)
      if (s.zombies.alive[i] && s.zombies.kind[i] === ZT_GAS_WRAITH) wraiths++;
    expect(wraiths).toBeGreaterThan(0);
  });

  it('fungal corpses grow into fruiting bodies', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'fungal');
    s.corpses.add(CX, CY, familyIndexOf('fungal'), s.tick + 2);
    run(w, 3);
    let fruit = 0;
    for (let i = 0; i < s.zombies.highWater; i++)
      if (s.zombies.alive[i] && s.zombies.kind[i] === ZT_FRUITING_BODY) fruit++;
    expect(fruit).toBe(1);
    expect(TYPE_SPEED[ZT_FRUITING_BODY]).toBe(0);
  });

  it('killed fungal zombies leave corpses that grow fruiting bodies unless burned; others stay down', () => {
    const risers = (w: CityWorld): number => {
      const d = w.s.corpses;
      let n = 0;
      for (let k = 0; k < d.pool.highWater; k++) if (d.pool.alive[k] && (d.riseTick[k] as number) >= 0) n++;
      return n;
    };
    const killMany = (w: CityWorld, type: number, n: number): void => {
      for (let k = 0; k < n; k++) killZombie(w.s, zombieAt(w, CX + (k % 10), CY + Math.floor(k / 10), type));
    };
    const f = emptyWorld();
    outbreak(f, 'fungal');
    const before = risers(f);
    killMany(f, ZT_WALKER, 200);
    const chance = FAMILIES.fungal.killedCorpseRiseChance ?? 0;
    expect(chance).toBeGreaterThan(0);
    expect((risers(f) - before) / 200).toBeCloseTo(chance, 1);
    const d = f.s.corpses;
    for (let k = 0; k < d.pool.highWater; k++)
      if (d.pool.alive[k] && (d.riseTick[k] as number) >= 0)
        expect(d.riseTick[k]).toBe(f.s.tick + FAMILIES.fungal.corpseRiseDelayS * TICK_RATE);
    burnArea(f.s, CX + 5, CY + 10, 20, 0, -1);
    expect(risers(f)).toBe(before);
    const fb = risers(f);
    killMany(f, ZT_FRUITING_BODY, 20);
    expect(risers(f)).toBe(fb);
    const v = emptyWorld();
    outbreak(v, 'viral');
    const vb = risers(v);
    killMany(v, ZT_WALKER, 50);
    expect(risers(v)).toBe(vb);
  });

  it('missions release infected animals releaseAfterS after the outbreak', () => {
    // Viral: dogs, no sewer spawns that could add animals meanwhile.
    const w = missionWorld({ pathogen: 'viral', classicStart: true });
    send(w, { playerId: 0, type: 'TriggerOutbreak', payload: {} as never });
    const s = w.s;
    const dog = ZOMBIE_TYPES.indexOf('dog');
    const dogs = (): number => {
      let n = 0;
      for (let i = 0; i < s.zombies.highWater; i++) if (s.zombies.alive[i] && s.zombies.kind[i] === dog) n++;
      return n;
    };
    run(w, 1);
    expect(dogs()).toBe(0);
    expect(s.outbreak.animalsAt).toBe(s.counters.outbreakTick + ANIMALS.releaseAfterS * TICK_RATE);
    run(w, ANIMALS.releaseAfterS * TICK_RATE + 1);
    expect(s.outbreak.animalsAt).toBe(-1);
    expect(dogs()).toBe(ANIMALS.perOutbreak);
  });
});

describe('sewer', () => {
  function manholeWorld(): { w: CityWorld; m: number; to: number } {
    const w = emptyWorld();
    const s = w.s;
    const sw = s.map.sewer;
    // A manhole with a neighbor; civilians at the neighbor.
    for (let m = 0; m < sw.manholeCount; m++) {
      const a = s.sewer.adjStart[m] as number;
      if ((s.sewer.adjStart[m + 1] as number) > a) {
        const to = s.sewer.adj[a] as number;
        placeCivilians(s, sw.x[to] as number, sw.y[to] as number, 20, 0);
        s.civilianHash.build(s.civilians);
        s.civilianHash.buildCounts();
        s.civiliansDirty = false;
        return { w, m, to };
      }
    }
    throw new Error('no tunnel');
  }

  it('rats travel through open tunnels to the manhole with the most humans', () => {
    const { w, m } = manholeWorld();
    const s = w.s;
    const sw = s.map.sewer;
    const r = zombieAt(w, sw.x[m] as number, sw.y[m] as number, ZT_RAT);
    const x0 = s.zombies.posX[r] as number;
    const y0 = s.zombies.posY[r] as number;
    for (let t = 0; t < TICK_RATE + 1; t++) {
      s.zombies.target[r] = -1;
      s.zt.unitTarget[r] = -1;
      if (s.sewer.infected[m]) break;
      pin(w, r, x0, y0);
      run(w, 1);
    }
    expect(s.sewer.infected[m]).toBe(1);
    const d = Math.hypot((s.zombies.posX[r] as number) - x0, (s.zombies.posY[r] as number) - y0);
    expect(d).toBeGreaterThan(SEWER.entryRadiusM);
  });

  it('manholes with infected traffic within SEWER.infestedWindowS are reported as infested', () => {
    const { w, m, to } = manholeWorld();
    const s = w.s;
    const sw = s.map.sewer;
    const r = zombieAt(w, sw.x[m] as number, sw.y[m] as number, ZT_RAT);
    const x0 = s.zombies.posX[r] as number;
    const y0 = s.zombies.posY[r] as number;
    for (let t = 0; t < TICK_RATE + 1 && !s.sewer.infected[m]; t++) {
      s.zombies.target[r] = -1;
      s.zt.unitTarget[r] = -1;
      pin(w, r, x0, y0);
      run(w, 1);
    }
    const infested = w.mission().sewer.infested;
    expect(infested).toContain(m);
    expect(infested).toContain(to);
    // Just inside the window (the trafficAt of a fresh world starts at -1 = never).
    const t0 = s.tick;
    s.tick = t0 + SEWER.infestedWindowS * TICK_RATE - 1;
    expect(w.mission().sewer.infested).toContain(m);
    s.tick = t0;
    s.sewer.trafficAt.fill(s.tick - SEWER.infestedWindowS * TICK_RATE);
    expect(w.mission().sewer.infested).toEqual([]);
  });

  it('SealManhole costs budget, needs engineers on site and then blocks the tunnel', () => {
    const { w, m } = manholeWorld();
    const s = w.s;
    const sw = s.map.sewer;
    const b0 = s.counters.budget;
    send(w, { playerId: 0, type: 'SealManhole', payload: { manholeId: m } });
    expect(s.counters.budget).toBe(b0 - SEWER.sealCost.budget);
    expect(s.sewer.sealState[m]).toBe(1);
    run(w, TICK_RATE * (SEWER.sealS + 2));
    expect(s.sewer.sealState[m]).toBe(1);
    unitAt(w, 'engineers', (sw.x[m] as number) + 2, sw.y[m] as number);
    run(w, TICK_RATE * (SEWER.sealS + 2));
    expect(s.sewer.sealState[m]).toBe(2);
    expect(w.mission().sewer.sealed).toEqual([m]);
    const r = zombieAt(w, sw.x[m] as number, sw.y[m] as number, ZT_RAT);
    const x0 = s.zombies.posX[r] as number;
    for (let t = 0; t < TICK_RATE + 1; t++) {
      pin(w, r, x0, s.zombies.posY[r] as number);
      run(w, 1);
    }
    expect(s.sewer.infected[m]).toBe(0);
  });

  it('engineer regiments seal manholes within their radius on their own (SealManhole cost and work)', () => {
    const sealR = REGIMENTS.engineers.sealRadiusM ?? 0;
    expect(sealR).toBeGreaterThan(0);
    const setup = (family: string) => {
      const w = emptyWorld();
      const s = w.s;
      const sw = s.map.sewer;
      // Post on open ground half the radius east of a manhole away from the map edge.
      let m = 0;
      while (m < sw.manholeCount && ((sw.x[m] as number) < 50 || (sw.x[m] as number) > s.sizeM - sealR)) m++;
      const px = (sw.x[m] as number) + sealR / 2;
      const py = sw.y[m] as number;
      outbreak(w, family, 2, 2);
      killZombie(s, s.outbreak.pzSlot);
      // No sewer spawns: this test is about the sealing.
      s.sewer.infected.fill(0);
      const b0 = s.counters.budget;
      send(w, {
        playerId: 0,
        type: 'PlaceRegiment',
        payload: { regimentType: 'engineers', target: { x: px, y: py }, mode: 'hold' },
      });
      return { w, s, px, py, spent: b0 - s.counters.budget };
    };
    const { w, s, px, py, spent } = setup('parasitic');
    const sw = s.map.sewer;
    const inside: number[] = [];
    for (let k = 0; k < sw.manholeCount; k++)
      if (Math.hypot((sw.x[k] as number) - px, (sw.y[k] as number) - py) <= sealR) inside.push(k);
    expect(inside.length).toBeGreaterThan(0);
    const b1 = s.counters.budget;
    run(w, TICK_RATE * 2);
    // The nearest one is paid at once (SealManhole cost) and in work.
    expect(b1 - s.counters.budget).toBe(SEWER.sealCost.budget);
    expect(inside.some((k) => s.sewer.sealState[k] === 1)).toBe(true);
    // One squad walks from manhole to manhole.
    run(w, TICK_RATE * 60 * 20);
    for (const k of inside) expect(s.sewer.sealState[k]).toBe(2);
    for (let k = 0; k < sw.manholeCount; k++) if (!inside.includes(k)) expect(s.sewer.sealState[k]).toBe(0);
    expect(b1 - s.counters.budget).toBe(inside.length * SEWER.sealCost.budget);
    // Done: the squad is back on its post.
    run(w, TICK_RATE * 120);
    const u = s.units.pool;
    for (let k = 0; k < u.highWater; k++)
      if (u.alive[k])
        expect(Math.hypot((u.posX[k] as number) - px, (u.posY[k] as number) - py)).toBeLessThan(12);
    expect(spent).toBeGreaterThan(0);
    // Families without the sewer route: nothing is sealed, nothing paid.
    const v = setup('viral');
    const vb = v.s.counters.budget;
    run(v.w, TICK_RATE * 60);
    expect(v.s.counters.budget).toBe(vb);
    for (let k = 0; k < sw.manholeCount; k++) expect(v.s.sewer.sealState[k]).toBe(0);
  });

  it('parasitic outbreaks spawn rats and larvae from infected manholes', () => {
    const w = emptyWorld();
    const s = w.s;
    outbreak(w, 'parasitic', OPEN.x1 - 10, OPEN.y1 - 10);
    const before = s.zombies.count;
    run(w, TICK_RATE * SEWER.spawnEveryS * 10 + 2);
    let sewerBorn = 0;
    for (let i = 0; i < s.zombies.highWater; i++) {
      const k = s.zombies.kind[i] as number;
      if (s.zombies.alive[i] && (k === ZT_RAT || k === ZT_LARVA)) sewerBorn++;
    }
    expect(s.zombies.count).toBeGreaterThan(before);
    expect(sewerBorn).toBeGreaterThan(0);
  });
});

describe('free mode stays as before', () => {
  it('a viral outbreak with combat uses no extended state', () => {
    const w = emptyWorld();
    outbreak(w, 'viral', CX, CY);
    for (let k = 0; k < 20; k++) zombieAt(w, CX + 10, CY, ZT_WALKER);
    unitAt(w, 'infantry', CX - 20, CY);
    unitAt(w, 'incendiary', CX - 20, CY + 5);
    run(w, TICK_RATE * 10);
    // Incendiary fire burns, but no hazard layer, mutation or codex state is created in free viral mode.
    expect(w.s.mutation.enabled).toBe(false);
    expect(w.s.extended).toBe(false);
  });
});
