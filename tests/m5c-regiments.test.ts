// M5c acceptance (decision 2026-12-03): regiments cost money, material and personnel; hold stays at the post,
// seek & destroy hunts and returns; upgrade strengthens; disband refunds personnel; wall perimeter closes a ring.
import { describe, expect, it } from 'vitest';
import type { Command, RegimentMode, RegimentTypeId } from '../src/core/commands';
import { SimHost } from '../src/core/sim-host';
import type { StructureView } from '../src/core/types/combat';
import type { ScenarioDef } from '../src/core/types/mission';
import type { RegimentView } from '../src/core/types/regiments';
import type { WorldOptions } from '../src/core/types/sim';
import type { AgentSection } from '../src/core/types/snapshot';
import { DISBAND_PERSONNEL_RETURN, REGIMENTS } from '../src/data/regiments';
import { createWorld } from '../src/sim/world';
import type { Point } from './m2-helpers';
import { clearResidents, spawn } from './m3-helpers';

const SEED = 11;
const START = { money: 100_000, material: 2000, personnel: 200 };
const POST_RING_M = 16;
const HUNT_DIST_M = 200;
const HORDE = 12;
const SETTLE_TICKS = 600;
const HUNT_MAX_TICKS = 6000;
const RETURN_MAX_TICKS = 6000;
const HOLD_TICKS = 1500;
const CELL_TOL_M = 4;

function scenario(): ScenarioDef {
  return {
    id: 'm5c-test',
    textKey: 'scenario.test',
    seed: SEED,
    size: 'small',
    era: 'present',
    faction: 'army',
    pathogen: 'viral',
    patientZeroSite: 'random',
    farmDurationS: 3600,
    classicStart: true,
    startResources: START,
    difficulty: 'normal',
    victory: { kinds: ['hold'], all: false },
  };
}

function newHost(): SimHost {
  const def = scenario();
  const options: WorldOptions = { size: def.size, scenario: def };
  const host = new SimHost(def.seed, options, createWorld);
  clearResidents(host.world);
  return host;
}

const cmd = (host: SimHost, type: Command['type'], payload: unknown): void =>
  host.enqueue({ tick: host.tick, playerId: 0, type, payload } as Command);

const run = (host: SimHost, ticks: number): void => {
  for (let t = 0; t < ticks; t++) host.runTick();
};

function waitUntil(host: SimHost, ok: () => boolean, maxTicks: number): number {
  let t = 0;
  while (t < maxTicks && !ok()) {
    host.runTick();
    t++;
  }
  return t;
}

const res = (host: SimHost) => host.world.mission().resources;
const regiments = (host: SimHost): RegimentView[] => host.world.mission().regiments;

/** Open ground (no building, walkable terrain) around a point: all cells within `half` m. */
function openAround(host: SimHost, x: number, y: number, half: number): boolean {
  const { terrain, widthCells: w, heightCells: h, cellSizeM: cs } = host.world.map;
  for (let yy = y - half; yy <= y + half; yy += cs)
    for (let xx = x - half; xx <= x + half; xx += cs) {
      const cx = Math.floor(xx / cs);
      const cy = Math.floor(yy / cs);
      if (cx < 1 || cy < 1 || cx >= w - 1 || cy >= h - 1) return false;
      const t = terrain[cy * w + cx];
      if (t !== 0 && t !== 2 && t !== 4) return false;
    }
  return true;
}

/** Centre of a free ground square of half-size `half` m, scanning from the map middle outwards (stable per seed). */
function openSpot(host: SimHost, half: number): Point {
  const { widthM, heightM } = host.world;
  const cx = widthM / 2;
  const cy = heightM / 2;
  for (let r = 0; r < Math.min(widthM, heightM) / 2 - half - 10; r += 10)
    for (let a = 0; a < 16; a++) {
      const x = cx + r * Math.cos((a * Math.PI) / 8);
      const y = cy + r * Math.sin((a * Math.PI) / 8);
      if (openAround(host, x, y, half)) return { x, y };
    }
  throw new Error('no open ground');
}

function unitPos(host: SimHost, unitId: number): Point | null {
  const n = host.world.units().length;
  const sec: AgentSection = {
    count: n,
    ids: new Uint32Array(n),
    pos: new Float32Array(2 * n),
    kind: new Uint8Array(n),
  };
  host.world.writeUnits(sec);
  for (let i = 0; i < sec.count; i++)
    if (sec.ids[i] === unitId) return { x: sec.pos[2 * i] as number, y: sec.pos[2 * i + 1] as number };
  return null;
}

const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

function place(host: SimHost, type: RegimentTypeId, at: Point, mode: RegimentMode): void {
  cmd(host, 'PlaceRegiment', { regimentType: type, target: { x: at.x, y: at.y }, mode });
}

/** Buys one regiment and waits until it stands at its post. */
function posted(host: SimHost, type: RegimentTypeId, at: Point, mode: RegimentMode): RegimentView {
  place(host, type, at, mode);
  waitUntil(host, () => regiments(host)[0]?.status === 'holding', SETTLE_TICKS * 4);
  const r = regiments(host)[0];
  if (r?.status !== 'holding') throw new Error('regiment did not reach its post');
  return r;
}

describe('M5c regiments', { timeout: 120_000 }, () => {
  it('buying a regiment pays money, material and personnel of level 1', () => {
    const host = newHost();
    host.runTick();
    const spot = openSpot(host, 10);
    const before = { ...res(host) };
    const cost = REGIMENTS.garrison.cost[0] as { money: number; material: number; personnel: number };
    place(host, 'garrison', spot, 'hold');
    host.runTick();
    const after = res(host);
    expect(regiments(host)).toHaveLength(1);
    expect(regiments(host)[0]?.type).toBe('garrison');
    expect(regiments(host)[0]?.level).toBe(1);
    // Income per tick is tiny: allow one unit of drift.
    expect(before.money.amount - after.money.amount).toBeCloseTo(cost.money, -1);
    expect(Math.abs(before.material.amount - after.material.amount - cost.material)).toBeLessThan(1.5);
    expect(Math.abs(before.personnel.amount - after.personnel.amount - cost.personnel)).toBeLessThan(1.5);
    expect(host.world.units().length).toBe(1);
  });

  it('a regiment without enough personnel is refused and nothing is paid', () => {
    const host = newHost();
    host.runTick();
    const spot = openSpot(host, 10);
    const buy = REGIMENTS.garrison.cost[0]?.personnel as number;
    // Buy until the pool cannot pay another level 1 garrison.
    const n = Math.floor(START.personnel / buy);
    for (let i = 0; i < n + 2; i++) {
      place(host, 'garrison', spot, 'hold');
      host.runTick();
    }
    expect(regiments(host).length).toBeLessThanOrEqual(n + 1);
    expect(regiments(host).length).toBeLessThan(n + 2);
    expect(res(host).personnel.amount).toBeGreaterThanOrEqual(0);
  });

  it('hold: the squad reaches its post and stays there while zombies are around', () => {
    const host = newHost();
    host.runTick();
    const spot = openSpot(host, 10);
    const r = posted(host, 'garrison', spot, 'hold');
    const u = r.unitIds[0] as number;
    expect(dist(unitPos(host, u) as Point, spot)).toBeLessThan(POST_RING_M);
    host.enqueue({ ...spawn({ x: spot.x + HUNT_DIST_M, y: spot.y }, HORDE, 'zombie'), tick: host.tick });
    let maxDrift = 0;
    for (let t = 0; t < HOLD_TICKS; t++) {
      host.runTick();
      if (t % 20 === 0) {
        const p = unitPos(host, u);
        if (p) maxDrift = Math.max(maxDrift, dist(p, spot));
      }
    }
    expect(maxDrift).toBeLessThan(POST_RING_M);
    expect(regiments(host)[0]?.status).not.toBe('hunting');
    expect(regiments(host)[0]?.mode).toBe('hold');
  });

  it('seek & destroy: leaves the post, kills the zombies in the radius, then returns to the post', () => {
    const host = newHost();
    host.runTick();
    const spot = openSpot(host, 10);
    const r = posted(host, 'machineGuns', spot, 'seekDestroy');
    const u = r.unitIds[0] as number;
    const killed0 = host.world.counters.zombiesKilled;
    host.enqueue({ ...spawn({ x: spot.x + HUNT_DIST_M, y: spot.y }, HORDE, 'zombie'), tick: host.tick });
    run(host, 2);
    expect(host.world.zombieCount).toBe(HORDE);
    let hunted = false;
    let maxDrift = 0;
    const done = waitUntil(
      host,
      () => {
        const p = unitPos(host, u);
        if (p) maxDrift = Math.max(maxDrift, dist(p, spot));
        if (regiments(host)[0]?.status === 'hunting') hunted = true;
        return host.world.zombieCount === 0;
      },
      HUNT_MAX_TICKS,
    );
    expect(done, 'zombies cleared in time').toBeLessThan(HUNT_MAX_TICKS);
    expect(hunted, 'status hunting was reported').toBe(true);
    expect(host.world.counters.zombiesKilled - killed0).toBeGreaterThanOrEqual(HORDE);
    expect(maxDrift, 'squad left the post').toBeGreaterThan(POST_RING_M);
    waitUntil(host, () => regiments(host)[0]?.status === 'holding', RETURN_MAX_TICKS);
    expect(regiments(host)[0]?.status).toBe('holding');
    const back = unitPos(host, u) as Point;
    expect(dist(back, spot), 'squad is back at the post').toBeLessThan(POST_RING_M);
    expect(regiments(host)[0]?.kills).toBeGreaterThan(0);
  });

  it('SetRegimentMode switches a posted regiment to seek & destroy', () => {
    const host = newHost();
    host.runTick();
    const spot = openSpot(host, 10);
    posted(host, 'machineGuns', spot, 'hold');
    cmd(host, 'SetRegimentMode', { regimentId: regiments(host)[0]?.id, mode: 'seekDestroy' });
    host.runTick();
    expect(regiments(host)[0]?.mode).toBe('seekDestroy');
  });

  it('upgrade: more squads, higher strength, the upgrade cost is paid', () => {
    const host = newHost();
    host.runTick();
    const spot = openSpot(host, 10);
    const r = posted(host, 'garrison', spot, 'hold');
    const before = { ...res(host) };
    const squads0 = r.unitIds.length;
    cmd(host, 'UpgradeRegiment', { regimentId: r.id });
    host.runTick();
    const up = regiments(host)[0] as RegimentView;
    const cost = REGIMENTS.garrison.cost[1] as { money: number; material: number; personnel: number };
    expect(up.level).toBe(2);
    expect(up.unitIds.length).toBeGreaterThan(squads0);
    expect(before.money.amount - res(host).money.amount).toBeCloseTo(cost.money, -1);
    expect(Math.abs(before.personnel.amount - res(host).personnel.amount - cost.personnel)).toBeLessThan(1.5);
    // The new squads walk to the post; the regiment is stronger than level 1 at full strength.
    waitUntil(host, () => regiments(host)[0]?.status === 'holding', SETTLE_TICKS * 4);
    expect(host.world.units().length).toBe(up.unitIds.length);
    let members = 0;
    for (const u of host.world.units()) members += u.members;
    expect(members).toBeGreaterThan(host.world.units().length);
  });

  it('disband returns personnel and removes the squads', () => {
    const host = newHost();
    host.runTick();
    const spot = openSpot(host, 10);
    const r = posted(host, 'garrison', spot, 'hold');
    const p1 = res(host).personnel.amount;
    const spent = REGIMENTS.garrison.cost[0]?.personnel as number;
    cmd(host, 'DisbandRegiment', { regimentId: r.id });
    host.runTick();
    expect(regiments(host)).toHaveLength(0);
    expect(host.world.units()).toHaveLength(0);
    const gain = res(host).personnel.amount - p1;
    expect(gain).toBeGreaterThan(0);
    expect(gain).toBeLessThanOrEqual(spent * DISBAND_PERSONNEL_RETURN + 1);
    expect(gain).toBeGreaterThanOrEqual(Math.floor(spent * DISBAND_PERSONNEL_RETURN) - 1);
  });
});

/** Shortest distance from p to the polyline segments of the given structures. */
function distToShapes(p: Point, list: StructureView[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const s of list) {
    const sh = s.shape;
    if (sh.length === 2) best = Math.min(best, Math.hypot(p.x - (sh[0] as number), p.y - (sh[1] as number)));
    for (let i = 0; i + 3 < sh.length; i += 2) {
      const ax = sh[i] as number;
      const ay = sh[i + 1] as number;
      const bx = sh[i + 2] as number;
      const by = sh[i + 3] as number;
      const dx = bx - ax;
      const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / l2));
      best = Math.min(best, Math.hypot(p.x - (ax + t * dx), p.y - (ay + t * dy)));
    }
  }
  return best;
}

describe('M5c wall perimeter', { timeout: 120_000 }, () => {
  const HALF = 25;

  function ring(c: Point): number[] {
    return [c.x - HALF, c.y - HALF, c.x + HALF, c.y - HALF, c.x + HALF, c.y + HALF, c.x - HALF, c.y + HALF];
  }

  /** Points along the four edges, 3 m apart, including the closing edge (last point back to the first). */
  function edgePoints(c: Point): Point[] {
    const pts = ring(c);
    const out: Point[] = [];
    for (let e = 0; e < 4; e++) {
      const ax = pts[2 * e] as number;
      const ay = pts[2 * e + 1] as number;
      const bx = pts[(2 * e + 2) % 8] as number;
      const by = pts[(2 * e + 3) % 8] as number;
      const n = Math.ceil(Math.hypot(bx - ax, by - ay) / 3);
      for (let k = 0; k < n; k++) out.push({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n });
    }
    return out;
  }

  it('four points build a closed ring: every edge, including the closing one, is walled', () => {
    const host = newHost();
    host.runTick();
    const c = openSpot(host, HALF + 6);
    const money0 = res(host).money.amount;
    cmd(host, 'PlaceWallPerimeter', { points: ring(c), kind: 'wall' });
    host.runTick();
    const walls = host.world.structures().filter((s) => s.kind === 'wall');
    expect(walls.length).toBeGreaterThan(4);
    expect(res(host).money.amount, 'walls cost money').toBeLessThan(money0);
    for (const p of edgePoints(c)) expect(distToShapes(p, walls)).toBeLessThanOrEqual(CELL_TOL_M);
  });

  it('fewer than four points build nothing', () => {
    const host = newHost();
    host.runTick();
    const c = openSpot(host, HALF + 6);
    cmd(host, 'PlaceWallPerimeter', { points: ring(c).slice(0, 6), kind: 'wall' });
    host.runTick();
    expect(host.world.structures()).toHaveLength(0);
  });

  it('a gate placed on the wall replaces that stretch; the rest of the wall stays', () => {
    const host = newHost();
    host.runTick();
    const c = openSpot(host, HALF + 6);
    cmd(host, 'PlaceWallPerimeter', { points: ring(c), kind: 'wall' });
    host.runTick();
    const wallLength = (): number => {
      let l = 0;
      for (const s of host.world.structures())
        if (s.kind === 'wall')
          for (let i = 0; i + 3 < s.shape.length; i += 2)
            l += Math.hypot(
              (s.shape[i + 2] as number) - (s.shape[i] as number),
              (s.shape[i + 3] as number) - (s.shape[i + 1] as number),
            );
      return l;
    };
    const before = wallLength();
    const mid = { x: c.x, y: c.y - HALF };
    cmd(host, 'PlaceStructure', { kind: 'gate', points: [mid.x, mid.y], rotation: 0 });
    host.runTick();
    const gates = host.world.structures().filter((s) => s.kind === 'gate');
    expect(gates).toHaveLength(1);
    expect(distToShapes(mid, gates)).toBeLessThanOrEqual(CELL_TOL_M);
    const after = wallLength();
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThan(before * 0.8);
    // Far edges are untouched.
    const walls = host.world.structures().filter((s) => s.kind === 'wall');
    expect(distToShapes({ x: c.x, y: c.y + HALF }, walls)).toBeLessThanOrEqual(CELL_TOL_M);
    expect(distToShapes({ x: c.x - HALF, y: c.y }, walls)).toBeLessThanOrEqual(CELL_TOL_M);
  });
});
