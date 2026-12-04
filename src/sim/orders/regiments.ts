// Regiments (decision 2026-12-03, ZAR-style): bought as a whole (money, material, personnel), placed on a building
// (garrison) or a spot, upgraded in levels 1..4, disbanded. Each regiment owns one order of the order system (posts,
// walking, garrisons); its squads never join other orders and losses are not replaced. Mode hold keeps the posts;
// seekDestroy sends the armed squads out after zombies within the hunt radius (0 = whole city) and back to the
// posts once there are none. Fixed-size SoA.
import type {
  Command,
  RegimentMode,
  RegimentTarget,
  RegimentTypeId,
  ResourceId,
  UnitTypeId,
} from '../../core/commands';
import type { RegimentView } from '../../core/types/regiments';
import { ORDER_LIMITS } from '../../data/orders';
import { DISBAND_PERSONNEL_RETURN, REGIMENT_RULES, REGIMENTS } from '../../data/regiments';
import { UNIT_TYPE_ORDER, UNITS } from '../../data/units/present';
import { removeUnit } from '../combat/unit-damage';
import { MV_ORDER, MV_PURSUIT, setGoal } from '../combat/unit-move';
import {
  ST_AGGRESSIVE,
  ST_HOLD,
  US_FREE,
  US_GARRISONED,
  US_POSTED,
  US_RETURNING,
  UT_BUILD,
  UT_RANGE,
} from '../combat/units';
import { R } from '../economy/economy';
import { pushRadio, RE } from '../environment/radio';
import { sealManhole } from '../infection/sewer';
import type { SimState } from '../state';
import { leaveBuilding } from './garrison';
import { buyUnit } from './order-system';
import { heldElsewhere, OK_BUILDING, OK_POINT, plan, snap } from './orders';

export const REG_TYPES = Object.keys(REGIMENTS) as RegimentTypeId[];
export const RM_HOLD = 0;
export const RM_SEEK = 1;
const MODES: readonly RegimentMode[] = ['hold', 'seekDestroy'];
const MAX = REGIMENT_RULES.maxRegiments;
const NT = UNIT_TYPE_ORDER.length;
const PTS2 = ORDER_LIMITS.maxLinePoints * 2;
const MAX_LEVEL = 4;

export class Regiments {
  readonly alive = new Uint8Array(MAX);
  readonly id = new Int32Array(MAX);
  readonly type = new Uint8Array(MAX);
  readonly level = new Uint8Array(MAX);
  readonly mode = new Uint8Array(MAX);
  /** Order slot owned by the regiment. */
  readonly order = new Int16Array(MAX).fill(-1);
  /** Garrisoned building (-1 open ground) and post point. */
  readonly building = new Int32Array(MAX).fill(-1);
  readonly postX = new Float32Array(MAX);
  readonly postY = new Float32Array(MAX);
  /** Members at full strength of the current level. */
  readonly full = new Uint16Array(MAX);
  /** Personnel spent on buying and upgrading (disband returns a share). */
  readonly personnel = new Float64Array(MAX);
  /** 1 while the regiment is away on an expedition. */
  readonly away = new Uint8Array(MAX);
  /** Kills of squads already gone. */
  readonly killsBank = new Int32Array(MAX);
  /** Seek & destroy: density cell the regiment hunts (-1 none) and the tick it was chosen; other regiments
   *  prefer clusters nobody hunts, so the city is swept instead of one cluster chased by everyone. */
  readonly huntCell = new Int32Array(MAX).fill(-1);
  readonly huntAt = new Int32Array(MAX);
  /** Engineers: manhole the regiment seals (-1 none) and the squad sent there (-1 none). */
  readonly sealTarget = new Int32Array(MAX).fill(-1);
  readonly sealUnit = new Int32Array(MAX).fill(-1);
  /** Per order slot: owning regiment, -1 none. */
  readonly orderOwner = new Int16Array(ORDER_LIMITS.maxOrders).fill(-1);
  /** Per unit slot: regiment, -1 none. */
  readonly regOf: Int16Array;
  highWater = 0;
  nextId = 1;
  version = 0;

  constructor(units: number) {
    this.regOf = new Int16Array(units).fill(-1);
  }

  /** Regiments were used: from then on they are part of the hash. */
  get used(): boolean {
    return this.nextId > 1;
  }

  ownerOf(o: number): number {
    return this.orderOwner[o] as number;
  }

  find(id: unknown): number {
    if (!Number.isInteger(id)) return -1;
    for (let r = 0; r < this.highWater; r++) if (this.alive[r] && this.id[r] === id) return r;
    return -1;
  }

  unitGone(s: SimState, u: number): void {
    const r = this.regOf[u] as number;
    if (r < 0) return;
    this.killsBank[r] = (this.killsBank[r] as number) + (s.units.kills[u] as number);
    if (this.sealUnit[r] === u) this.sealUnit[r] = -1;
    this.regOf[u] = -1;
    this.version++;
    // Last squad gone (not a disband): the regiment is lost.
    if (!this.alive[r] || !s.units.pool.alive[u] || (s.units.members[u] as number) > 0) return;
    for (let v = 0; v < this.regOf.length; v++) if (this.regOf[v] === r) return;
    pushRadio(s, RE.regimentLost, this.postX[r] as number, this.postY[r] as number, this.id[r] as number);
  }

  hashArrays(): ArrayBufferView[] {
    return [
      this.alive,
      this.id,
      this.type,
      this.level,
      this.mode,
      this.order,
      this.building,
      this.postX,
      this.postY,
      this.full,
      this.personnel,
      this.killsBank,
      this.away,
      this.huntCell,
      this.huntAt,
      this.sealTarget,
      this.sealUnit,
      this.orderOwner,
      this.regOf,
      Int32Array.of(this.highWater, this.nextId),
    ];
  }
}

function fullMembers(type: RegimentTypeId, level: number): number {
  const comp = REGIMENTS[type].squads[level - 1] ?? {};
  let m = 0;
  for (const [t, c] of Object.entries(comp)) m += (UNITS[t as UnitTypeId]?.size ?? 0) * (c as number);
  return m;
}

function request(type: RegimentTypeId, level: number): Uint8Array {
  const out = new Uint8Array(NT);
  const comp = REGIMENTS[type].squads[level - 1] ?? {};
  for (let t = 0; t < NT; t++) out[t] = comp[UNIT_TYPE_ORDER[t] as UnitTypeId] ?? 0;
  return out;
}

/** Puts regiment squad u back on a free post of its type (walks there, enters the building). */
function toPost(s: SimState, r: number, u: number): void {
  const O = s.orders;
  const o = s.regiments.order[r] as number;
  const t = s.units.pool.kind[u] as number;
  for (let k = 0; k < (O.slotCount[o] as number); k++) {
    const i = o * O.slots + k;
    if (O.slotType[i] !== t || (O.slotUnit[i] as number) >= 0) continue;
    O.assign(s, o, k, u);
    return;
  }
}

/** Spawns the squads missing for the regiment's level (HQ in missions, else at the post) and posts them. */
function spawnSquads(s: SimState, r: number): void {
  const G = s.regiments;
  const U = s.units;
  const p = U.pool;
  const type = REG_TYPES[G.type[r] as number] as RegimentTypeId;
  const want = request(type, G.level[r] as number);
  for (let u = 0; u < p.highWater; u++)
    if (p.alive[u] && G.regOf[u] === r)
      want[p.kind[u] as number] = Math.max(0, (want[p.kind[u] as number] as number) - 1);
  const [sx, sy] = snap(s, G.postX[r] as number, G.postY[r] as number);
  for (let t = 0; t < NT; t++) {
    for (let k = 0; k < (want[t] as number); k++) {
      const u = buyUnit(s, UNIT_TYPE_ORDER[t] as UnitTypeId, sx, sy, 0);
      if (u < 0) return;
      G.regOf[u] = r;
      toPost(s, r, u);
    }
  }
}

function parseTarget(
  s: SimState,
  target: RegimentTarget,
  garrison: boolean,
): [number, number, number] | null {
  if (!target || typeof target !== 'object') return null;
  const B = s.map.buildings;
  if ('buildingId' in target) {
    const b = target.buildingId;
    if (!Number.isInteger(b) || b < 0 || b >= B.count) return null;
    const cm = s.cellM;
    const x = ((B.x[b] as number) + (B.w[b] as number) / 2) * cm;
    const y = ((B.y[b] as number) + (B.h[b] as number) / 2) * cm;
    if (!garrison) return [-1, x, y];
    if ((s.orders.integrity[b] as number) <= 0 || heldElsewhere(s.orders, -1, b)) return null;
    return [b, x, y];
  }
  const { x, y } = target as { x: number; y: number };
  if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y))
    return null;
  if (!s.inMap(x, y)) return null;
  return [-1, x, y];
}

/** PlaceRegiment: pays level 1 and sends the squads to the post. Returns the regiment slot or -1. */
export function placeRegiment(
  s: SimState,
  type: RegimentTypeId,
  target: RegimentTarget,
  mode: RegimentMode,
): number {
  const G = s.regiments;
  const O = s.orders;
  const e = s.eco;
  const spec = REGIMENTS[type];
  const m = MODES.indexOf(mode);
  if (!spec || m < 0) return -1;
  const post = parseTarget(s, target, spec.garrison);
  if (!post) return -1;
  let r = 0;
  while (r < MAX && G.alive[r]) r++;
  if (r >= MAX) return -1;
  const cost: Partial<Record<ResourceId, number>> = spec.cost[0] ?? {};
  const f = e.costFactor;
  if (!e.canPay(s.counters.budget, cost, f)) return -1;
  const [b, x, y] = post;
  const o = O.open(b >= 0 ? OK_BUILDING : OK_POINT, request(type, 1), ST_HOLD);
  if (o < 0) return -1;
  s.counters.budget -= e.pay(cost, f);
  G.alive[r] = 1;
  G.id[r] = G.nextId++;
  G.type[r] = REG_TYPES.indexOf(type);
  G.level[r] = 1;
  G.mode[r] = m;
  G.order[r] = o;
  G.building[r] = b;
  G.postX[r] = Math.fround(x);
  G.postY[r] = Math.fround(y);
  G.full[r] = fullMembers(type, 1);
  G.personnel[r] = e.active ? (cost.personnel ?? 0) : 0;
  G.killsBank[r] = 0;
  G.away[r] = 0;
  G.sealTarget[r] = -1;
  G.sealUnit[r] = -1;
  G.orderOwner[o] = r;
  G.highWater = Math.max(G.highWater, r + 1);
  O.building[o] = b;
  O.shape[o * PTS2] = Math.fround(x);
  O.shape[o * PTS2 + 1] = Math.fround(y);
  O.shapeLen[o] = 1;
  plan(s, o);
  spawnSquads(s, r);
  G.version++;
  return r;
}

/** UpgradeRegiment: next level, fills the squads up to its composition (losses included). */
export function upgradeRegiment(s: SimState, id: unknown): boolean {
  const G = s.regiments;
  const e = s.eco;
  const r = G.find(id);
  if (r < 0 || G.away[r] || (G.level[r] as number) >= MAX_LEVEL) return false;
  const type = REG_TYPES[G.type[r] as number] as RegimentTypeId;
  const cost: Partial<Record<ResourceId, number>> = REGIMENTS[type].cost[G.level[r] as number] ?? {};
  const f = e.costFactor;
  if (!e.canPay(s.counters.budget, cost, f)) return false;
  s.counters.budget -= e.pay(cost, f);
  G.level[r] = (G.level[r] as number) + 1;
  G.full[r] = fullMembers(type, G.level[r] as number);
  if (e.active) G.personnel[r] = (G.personnel[r] as number) + (cost.personnel ?? 0);
  const o = G.order[r] as number;
  s.orders.request.set(request(type, G.level[r] as number), o * NT);
  plan(s, o);
  spawnSquads(s, r);
  G.version++;
  return true;
}

/** DisbandRegiment: squads leave the map, a share of the spent personnel (by strength) returns. */
export function disbandRegiment(s: SimState, id: unknown): boolean {
  const G = s.regiments;
  const r = G.find(id);
  if (r < 0) return false;
  const back = Math.floor((G.personnel[r] as number) * DISBAND_PERSONNEL_RETURN * strength(s, r));
  if (s.eco.active) s.eco.amount[R.personnel] = (s.eco.amount[R.personnel] as number) + back;
  const p = s.units.pool;
  for (let u = 0; u < p.highWater; u++) if (p.alive[u] && G.regOf[u] === r) removeUnit(s, u);
  const o = G.order[r] as number;
  G.orderOwner[o] = -1;
  s.orders.close(s, o);
  G.alive[r] = 0;
  G.order[r] = -1;
  while (G.highWater > 0 && !G.alive[G.highWater - 1]) G.highWater--;
  G.version++;
  return true;
}

export function setRegimentMode(s: SimState, id: unknown, mode: RegimentMode): boolean {
  const G = s.regiments;
  const r = G.find(id);
  const m = MODES.indexOf(mode);
  if (r < 0 || m < 0) return false;
  G.mode[r] = m;
  G.version++;
  return true;
}

/** Living members relative to the full level. */
function strength(s: SimState, r: number): number {
  const G = s.regiments;
  const U = s.units;
  const p = U.pool;
  let m = 0;
  for (let u = 0; u < p.highWater; u++) if (p.alive[u] && G.regOf[u] === r) m += U.members[u] as number;
  const full = G.full[r] as number;
  return full > 0 ? Math.min(1, m / full) : 0;
}

export function applyRegimentCommand(s: SimState, cmd: Command): boolean {
  switch (cmd.type) {
    case 'PlaceRegiment':
      placeRegiment(s, cmd.payload.regimentType, cmd.payload.target, cmd.payload.mode);
      return true;
    case 'SetRegimentMode':
      setRegimentMode(s, cmd.payload.regimentId, cmd.payload.mode);
      return true;
    case 'UpgradeRegiment':
      upgradeRegiment(s, cmd.payload.regimentId);
      return true;
    case 'DisbandRegiment':
      disbandRegiment(s, cmd.payload.regimentId);
      return true;
    default:
      return false;
  }
}

/** Density cell c is hunted by another regiment (claim younger than two hunt checks). */
function claimed(s: SimState, r: number, c: number, tick: number): boolean {
  const G = s.regiments;
  const fresh = tick - 2 * REGIMENT_RULES.huntCheckTicks;
  for (let q = 0; q < G.highWater; q++)
    if (q !== r && G.alive[q] && G.huntCell[q] === c && (G.huntAt[q] as number) >= fresh) return true;
  return false;
}

/**
 * Nearest density cell with zombies to (x, y) whose centroid lies within `huntR` of the post (0 = anywhere),
 * ring by ring, preferring cells no other regiment hunts; writes the centroid to s.density.cx/cy and returns the
 * cell, -1 if none.
 */
function nearestCluster(
  s: SimState,
  r: number,
  x: number,
  y: number,
  px: number,
  py: number,
  huntR: number,
  tick: number,
): number {
  const d = s.density;
  const side = d.side;
  const gx = d.coord(x);
  const gy = d.coord(y);
  const cellM = s.sizeM / side;
  // Cells beyond the hunt circle (seen from the unit) cannot hold valid clusters.
  const reach = huntR > 0 ? Math.sqrt((x - px) * (x - px) + (y - py) * (y - py)) + huntR : s.sizeM * 2;
  const maxRing = Math.min(side, Math.ceil(reach / cellM) + 1);
  let taken = -1;
  for (let ring = 0; ring <= maxRing; ring++) {
    let best = -1;
    let bestD = Number.POSITIVE_INFINITY;
    let bestTaken = -1;
    let bestTakenD = Number.POSITIVE_INFINITY;
    for (let yy = gy - ring; yy <= gy + ring; yy++) {
      if (yy < 0 || yy >= side) continue;
      const edge = yy === gy - ring || yy === gy + ring;
      for (let xx = gx - ring; xx <= gx + ring; xx += edge || ring === 0 ? 1 : 2 * ring) {
        if (xx < 0 || xx >= side) continue;
        const c = yy * side + xx;
        const m = d.count[c] as number;
        if (m === 0) continue;
        const cx = (d.sumX[c] as number) / m;
        const cy = (d.sumY[c] as number) / m;
        if (huntR > 0 && (cx - px) * (cx - px) + (cy - py) * (cy - py) > huntR * huntR) continue;
        const dd = (cx - x) * (cx - x) + (cy - y) * (cy - y);
        if (claimed(s, r, c, tick)) {
          if (dd < bestTakenD) {
            bestTakenD = dd;
            bestTaken = c;
          }
        } else if (dd < bestD) {
          bestD = dd;
          best = c;
        }
      }
    }
    if (taken < 0) taken = bestTaken;
    if (best >= 0) return centroid(s, best);
  }
  return taken >= 0 ? centroid(s, taken) : -1;
}

/**
 * The cluster regiment r already hunts, or the neighbor cell it moved into (most zombies): hunters stay on one
 * cluster until it is gone instead of switching whenever another cell becomes the nearest. -1 if none.
 */
function followCluster(s: SimState, r: number, px: number, py: number, huntR: number, tick: number): number {
  const G = s.regiments;
  const c0 = G.huntCell[r] as number;
  if (c0 < 0 || tick - (G.huntAt[r] as number) > 2 * REGIMENT_RULES.huntCheckTicks) return -1;
  const d = s.density;
  const side = d.side;
  const gx = c0 % side;
  const gy = (c0 - gx) / side;
  let best = (d.count[c0] as number) > 0 ? c0 : -1;
  if (best < 0) {
    let most = 0;
    for (let yy = Math.max(0, gy - 1); yy <= Math.min(side - 1, gy + 1); yy++)
      for (let xx = Math.max(0, gx - 1); xx <= Math.min(side - 1, gx + 1); xx++) {
        const m = d.count[yy * side + xx] as number;
        if (m > most) {
          most = m;
          best = yy * side + xx;
        }
      }
  }
  if (best < 0) return -1;
  centroid(s, best);
  if (huntR > 0 && (d.cx - px) * (d.cx - px) + (d.cy - py) * (d.cy - py) > huntR * huntR) return -1;
  return best;
}

function centroid(s: SimState, c: number): number {
  const d = s.density;
  const m = d.count[c] as number;
  d.cx = (d.sumX[c] as number) / m;
  d.cy = (d.sumY[c] as number) / m;
  return c;
}

/**
 * Hunting squad u of regiment r heads for the nearest zombie cluster in the hunt area and closes in to
 * engageRangeShare of its range; in range without a target (no line of sight) it walks up to the cluster.
 */
function hunt(s: SimState, r: number, u: number, px: number, py: number, huntR: number, tick: number): void {
  const U = s.units;
  const p = U.pool;
  if ((p.target[u] as number) >= 0) return;
  const x = p.posX[u] as number;
  const y = p.posY[u] as number;
  const G = s.regiments;
  let c = followCluster(s, r, px, py, huntR, tick);
  if (c < 0) c = nearestCluster(s, r, x, y, px, py, huntR, tick);
  if (c < 0) return;
  G.huntCell[r] = c;
  G.huntAt[r] = tick;
  const dx = s.density.cx - x;
  const dy = s.density.cy - y;
  const d = Math.sqrt(dx * dx + dy * dy);
  let keep = REGIMENT_RULES.engageRangeShare * (UT_RANGE[p.kind[u] as number] as number);
  // Already about in range but without a target: no line of sight, walk up to the cluster.
  if (d <= keep + REGIMENT_RULES.closeInM) {
    if (d <= REGIMENT_RULES.closeInM) return;
    keep = REGIMENT_RULES.closeInM;
  }
  const gx = x + (dx * (d - keep)) / d;
  const gy = y + (dy * (d - keep)) / d;
  const rm = REGIMENT_RULES.retargetM;
  if (U.moving[u] === MV_PURSUIT) {
    const ex = (U.goalX[u] as number) - gx;
    const ey = (U.goalY[u] as number) - gy;
    if (ex * ex + ey * ey < rm * rm) return;
  }
  setGoal(s, u, gx, gy, MV_PURSUIT);
}

/** Squad u leaves its post (and building) and moves freely. */
function leavePost(s: SimState, u: number): void {
  const U = s.units;
  const O = s.orders;
  const k = (U.order[u] as number) * O.slots + (U.post[u] as number);
  if (O.slotUnit[k] === u) O.slotUnit[k] = -1;
  U.order[u] = -1;
  if ((U.garrison[u] as number) >= 0) leaveBuilding(s, u);
  U.ostate[u] = US_FREE;
  O.version++;
  s.regiments.version++;
}

/** Manhole m is the seal target of a regiment other than r. */
function sealTaken(s: SimState, r: number, m: number): boolean {
  const G = s.regiments;
  for (let q = 0; q < G.highWater; q++) if (q !== r && G.alive[q] && G.sealTarget[q] === m) return true;
  return false;
}

/**
 * Engineers seal manholes on their own (SealManhole logic: cost on start, work by engineers within
 * SEWER.sealRadiusM): the nearest unsealed manhole within sealR of the post nobody else seals; one squad walks there
 * and returns to its post once it is sealed.
 */
function autoSeal(s: SimState, r: number, px: number, py: number, sealR: number): void {
  const G = s.regiments;
  const sw = s.sewer;
  const o = s.outbreak;
  if (sw.count === 0 || !o.started || !o.spec.routes.includes('sewer')) return;
  let m = G.sealTarget[r] as number;
  if (m >= 0 && sw.sealState[m] === 2) {
    G.sealTarget[r] = -1;
    G.sealUnit[r] = -1;
    G.version++;
    m = -1;
  }
  if (m < 0) {
    const xs = s.map.sewer.x;
    const ys = s.map.sewer.y;
    let best = sealR * sealR;
    for (let k = 0; k < sw.count; k++) {
      if (sw.sealState[k] === 2 || sealTaken(s, r, k)) continue;
      const dx = (xs[k] as number) - px;
      const dy = (ys[k] as number) - py;
      const d = dx * dx + dy * dy;
      if (d <= best) {
        best = d;
        m = k;
      }
    }
    if (m < 0 || (sw.sealState[m] === 0 && !sealManhole(s, m))) return;
    G.sealTarget[r] = m;
    G.version++;
  }
  let u = G.sealUnit[r] as number;
  const U = s.units;
  const p = U.pool;
  if (u < 0) {
    for (let k = 0; k < p.highWater && u < 0; k++)
      if (p.alive[k] && G.regOf[k] === r && UT_BUILD[p.kind[k] as number] && !U.broken[k]) u = k;
    if (u < 0) return;
    G.sealUnit[r] = u;
    if ((U.order[u] as number) >= 0) leavePost(s, u);
  }
  const gx = s.map.sewer.x[m] as number;
  const gy = s.map.sewer.y[m] as number;
  const dx = (p.posX[u] as number) - gx;
  const dy = (p.posY[u] as number) - gy;
  const near = REGIMENT_RULES.closeInM;
  if (dx * dx + dy * dy > near * near && U.moving[u] !== MV_ORDER) setGoal(s, u, gx, gy, MV_ORDER);
}

/** Zombies in the hunt area of regiment r. */
function targets(s: SimState, r: number, huntR: number): number {
  const G = s.regiments;
  if (huntR <= 0) return s.zombies.count;
  return s.density.query(G.postX[r] as number, G.postY[r] as number, huntR);
}

/** Per tick after the order system: seek & destroy and return to the posts, staggered per regiment. */
export function updateRegiments(s: SimState, tick: number): void {
  const G = s.regiments;
  if (G.highWater === 0) return;
  const U = s.units;
  const p = U.pool;
  for (let r = 0; r < G.highWater; r++) {
    if (!G.alive[r] || (tick + r) % REGIMENT_RULES.huntCheckTicks !== 0) continue;
    const huntR = REGIMENTS[REG_TYPES[G.type[r] as number] as RegimentTypeId].huntRadiusM;
    const seek = G.mode[r] === RM_SEEK && targets(s, r, huntR) > 0;
    const px = G.postX[r] as number;
    const py = G.postY[r] as number;
    const sealR = REGIMENTS[REG_TYPES[G.type[r] as number] as RegimentTypeId].sealRadiusM ?? 0;
    if (sealR > 0 && !G.away[r]) autoSeal(s, r, px, py, sealR);
    for (let u = 0; u < p.highWater; u++) {
      if (!p.alive[u] || G.regOf[u] !== r || G.sealUnit[r] === u) continue;
      const armed = (UT_RANGE[p.kind[u] as number] as number) > 0;
      if (!seek || !armed || U.broken[u]) {
        // Back to the post: hunters, squads pushed out of their order (released, building lost).
        if ((U.order[u] as number) < 0) {
          U.ostate[u] = US_RETURNING;
          toPost(s, r, u);
        }
        continue;
      }
      if ((U.order[u] as number) >= 0) {
        // Leave the post (and the building: it does not fire meanwhile).
        leavePost(s, u);
        U.stance[u] = ST_AGGRESSIVE;
      }
      hunt(s, r, u, px, py, huntR, tick);
    }
  }
}

export function regimentViews(s: SimState): RegimentView[] {
  const G = s.regiments;
  const U = s.units;
  const p = U.pool;
  const out: RegimentView[] = [];
  for (let r = 0; r < G.highWater; r++) {
    if (!G.alive[r]) continue;
    const unitIds: number[] = [];
    let kills = G.killsBank[r] as number;
    let moving = false;
    let hunting = false;
    for (let u = 0; u < p.highWater; u++) {
      if (!p.alive[u] || G.regOf[u] !== r) continue;
      unitIds.push(u);
      kills += U.kills[u] as number;
      const st = U.ostate[u] as number;
      if (st === US_FREE) hunting = true;
      else if (st !== US_POSTED && st !== US_GARRISONED) moving = true;
    }
    const status: RegimentView['status'] = G.away[r]
      ? 'expedition'
      : unitIds.length === 0
        ? 'broken'
        : hunting
          ? 'hunting'
          : moving
            ? 'moving'
            : 'holding';
    out.push({
      id: G.id[r] as number,
      type: REG_TYPES[G.type[r] as number] as RegimentTypeId,
      level: G.level[r] as number,
      mode: MODES[G.mode[r] as number] as RegimentMode,
      post: { buildingId: G.building[r] as number, x: G.postX[r] as number, y: G.postY[r] as number },
      unitIds,
      strength: strength(s, r),
      status,
      kills,
    });
  }
  return out;
}
