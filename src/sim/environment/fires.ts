// Fire (GDD 5 Feuer, Gebäudezustände; GDD 8 rule 6): building fires and ground fires on the 8 m hazard grid. Once
// per second burning buildings spread to neighbours (downwind more, rain halves it), ground fires spread through
// vegetation and into buildings, fuel burns down (buildings end as ruins), smoke rises and drifts. Burning ground
// cells block zombies without a close target and cost units extra in A*. Incendiary hits, explosions and lightning
// ignite. Random draws come from the environment stream, so fires never shift the simulation stream.
import { TICK_RATE } from '../../core/loop';
import { CELL_SIZE_M, TERRAIN } from '../../core/types/map';
import { ENVIRONMENT } from '../../data/pathogens/families';
import { FIRE } from '../../data/weather';
import { HZ_GROUND, HZ_MYCELIUM, HZ_SPORES, shiftGrid } from '../infection/hazards';
import { cosU, sinU } from '../math/trig';
import { evict } from '../orders/garrison';
import type { SimState } from '../state';
import { pushRadio, RE } from './radio';

export const BS_INTACT = 0;
export const BS_DAMAGED = 1;
export const BS_BURNING = 2;
export const BS_RUIN = 3;
export const BUILDING_STATES = ['intact', 'damaged', 'burning', 'ruin'] as const;

/** Static kind of a fire cell: water/nothing, open ground or road, vegetation, building. */
const CK_NONE = 0;
const CK_GROUND = 1;
const CK_VEG = 2;
const CK_BUILDING = 3;
const SEC = TICK_RATE;
const NX = [1, 1, 0, -1, -1, -1, 0, 1];
const NY = [0, -1, -1, -1, 0, 1, 1, 1];
const INV_SQRT2 = Math.SQRT1_2;
const BURN_LAYERS = [HZ_SPORES, HZ_MYCELIUM, HZ_GROUND];

export class Fires {
  readonly cellM = ENVIRONMENT.cellM;
  readonly side: number;
  /** Map cells per fire cell along one axis. */
  readonly ratio: number;
  /** Per city building: BS_* state and fuel seconds left while burning. */
  readonly bState: Uint8Array;
  readonly bFuel: Float32Array;
  /** Burning buildings in ignition order. */
  readonly bList: Int32Array;
  bCount = 0;
  /** Per fire cell: ground fire fuel seconds left (> 0 burning, -1 burnt vegetation), list of burning cells. */
  readonly gFuel: Float32Array;
  readonly gList: Int32Array;
  gCount = 0;
  /** Per fire cell: fire intensity 0..255 and smoke 0..255. */
  readonly fire: Uint8Array;
  readonly smoke: Float32Array;
  smokeActive = false;
  /** Per map cell: 1 while a ground fire burns there (movement and A*). */
  readonly burning: Uint8Array;
  /**
   * Static, derived from the map and built on first use (prepare); left out of saves, so a restored world
   * rebuilds them. staticReady[0] = 1 once built (a typed array so it is left out together with them).
   */
  readonly staticReady = new Uint8Array(1);
  readonly cellKind: Uint8Array;
  readonly cellBuilding: Int32Array;
  nbStart: Int32Array = new Int32Array(0);
  nbItem: Int32Array = new Int32Array(0);
  nbUx: Float32Array = new Float32Array(0);
  nbUy: Float32Array = new Float32Array(0);
  nbW: Float32Array = new Float32Array(0);
  /** Some fire ever burned: from then on part of the hash. */
  used = false;
  /** Bumped when a building state changes (render). */
  version = 0;
  /** The fire field must be stamped again. */
  dirty = false;

  constructor(s: SimState) {
    const map = s.map;
    this.ratio = Math.round(this.cellM / CELL_SIZE_M);
    this.side = Math.ceil(s.sizeM / this.cellM);
    const cells = this.side * this.side;
    const B = map.buildings;
    this.bState = new Uint8Array(B.count);
    this.bFuel = new Float32Array(B.count);
    this.bList = new Int32Array(B.count);
    this.gFuel = new Float32Array(cells);
    this.gList = new Int32Array(FIRE.maxGroundFires);
    this.fire = new Uint8Array(cells);
    this.smoke = new Float32Array(cells);
    this.burning = new Uint8Array(s.cells);
    this.cellKind = new Uint8Array(cells);
    this.cellBuilding = new Int32Array(cells);
  }

  /** Builds the static arrays (cell kinds, building neighbours) once. */
  prepare(s: SimState): void {
    if (this.staticReady[0]) return;
    this.staticReady[0] = 1;
    const map = s.map;
    this.cellKind.fill(CK_NONE);
    this.cellBuilding.fill(-1);
    const n = s.n;
    const r = this.ratio;
    // One pass over the map cells: building beats vegetation beats open ground (first building in row order).
    const kind = this.cellKind;
    const bld = this.cellBuilding;
    const side = this.side;
    const bid = map.buildingId;
    const ter = map.terrain;
    const fxOf = new Int32Array(n);
    for (let x = 0; x < n; x++) fxOf[x] = Math.floor(x / r);
    for (let y = 0; y < n; y++) {
      const row = Math.floor(y / r) * side;
      for (let x = 0; x < n; x++) {
        const c = y * n + x;
        const fc = row + (fxOf[x] as number);
        const b = bid[c] as number;
        const k = kind[fc] as number;
        if (b >= 0) {
          if (k !== CK_BUILDING) {
            kind[fc] = CK_BUILDING;
            bld[fc] = b;
          }
          continue;
        }
        const t = ter[c] as number;
        if (k < CK_VEG && (t === TERRAIN.park || t === TERRAIN.forest)) kind[fc] = CK_VEG;
        else if (k === CK_NONE && t !== TERRAIN.water && t !== TERRAIN.building) kind[fc] = CK_GROUND;
      }
    }
    const nb = neighbours(s);
    this.nbStart = nb.start;
    this.nbItem = nb.item;
    this.nbUx = nb.ux;
    this.nbUy = nb.uy;
    this.nbW = nb.w;
  }

  /** Ground fires burn somewhere (movement checks are skipped otherwise). */
  get any(): boolean {
    return this.gCount > 0;
  }

  /** Fire cell of (x, y) in meters. */
  cellAt(x: number, y: number): number {
    const side = this.side;
    const cx = Math.min(side - 1, Math.max(0, Math.floor(x / this.cellM)));
    const cy = Math.min(side - 1, Math.max(0, Math.floor(y / this.cellM)));
    return cy * side + cx;
  }

  shiftSmoke(sx: number, sy: number): void {
    this.smokeActive = shiftGrid(this.smoke, 0, this.side, sx, sy);
  }

  /** Arrays derived from the map (left out of saves). */
  scratch(): ArrayBufferView[] {
    return [
      this.staticReady,
      this.cellKind,
      this.cellBuilding,
      this.nbStart,
      this.nbItem,
      this.nbUx,
      this.nbUy,
      this.nbW,
    ];
  }

  hashArrays(): ArrayBufferView[] {
    return [
      this.bState,
      this.bFuel,
      this.bList.subarray(0, this.bCount),
      this.gFuel,
      this.gList.subarray(0, this.gCount),
      this.fire,
      this.smoke,
      this.burning,
      Int32Array.of(this.bCount, this.gCount, this.smokeActive ? 1 : 0, this.dirty ? 1 : 0),
    ];
  }
}

/** Building neighbour lists: other buildings within neighbourGapM (rectangle gap), unit direction, closeness weight. */
function neighbours(s: SimState): {
  start: Int32Array;
  item: Int32Array;
  ux: Float32Array;
  uy: Float32Array;
  w: Float32Array;
} {
  const B = s.map.buildings;
  const nb = B.count;
  const cm = CELL_SIZE_M;
  const gapM = FIRE.neighbourGapM;
  // Buckets of 8 map cells; a building is listed in every bucket its rectangle touches.
  const bc = 8;
  const side = Math.ceil(s.n / bc);
  const head = new Int32Array(side * side + 1);
  const span = (b: number, f: (k: number) => void): void => {
    const x0 = Math.floor((B.x[b] as number) / bc);
    const y0 = Math.floor((B.y[b] as number) / bc);
    const x1 = Math.min(side - 1, Math.floor(((B.x[b] as number) + (B.w[b] as number) - 1) / bc));
    const y1 = Math.min(side - 1, Math.floor(((B.y[b] as number) + (B.h[b] as number) - 1) / bc));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f(y * side + x);
  };
  for (let b = 0; b < nb; b++) span(b, (k) => (head[k + 1] = (head[k + 1] as number) + 1));
  for (let k = 0; k < side * side; k++) head[k + 1] = (head[k + 1] as number) + (head[k] as number);
  const fillAt = head.slice(0, side * side);
  const items = new Int32Array(head[side * side] as number);
  for (let b = 0; b < nb; b++)
    span(b, (k) => {
      items[fillAt[k] as number] = b;
      fillAt[k] = (fillAt[k] as number) + 1;
    });
  const gapCells = Math.ceil(gapM / cm);
  const seen = new Int32Array(nb).fill(-1);
  const start = new Int32Array(nb + 1);
  let cap = nb * 8;
  let item = new Int32Array(cap);
  let ux = new Float32Array(cap);
  let uy = new Float32Array(cap);
  let w = new Float32Array(cap);
  let m = 0;
  const found: number[] = [];
  for (let a = 0; a < nb; a++) {
    start[a] = m;
    const ax0 = B.x[a] as number;
    const ay0 = B.y[a] as number;
    const ax1 = ax0 + (B.w[a] as number);
    const ay1 = ay0 + (B.h[a] as number);
    const acx = (ax0 + ax1) / 2;
    const acy = (ay0 + ay1) / 2;
    found.length = 0;
    const qx0 = Math.max(0, Math.floor((ax0 - gapCells) / bc));
    const qy0 = Math.max(0, Math.floor((ay0 - gapCells) / bc));
    const qx1 = Math.min(side - 1, Math.floor((ax1 + gapCells) / bc));
    const qy1 = Math.min(side - 1, Math.floor((ay1 + gapCells) / bc));
    for (let gy = qy0; gy <= qy1; gy++)
      for (let gx = qx0; gx <= qx1; gx++) {
        const k = gy * side + gx;
        for (let q = head[k] as number; q < (head[k + 1] as number); q++) {
          const b = items[q] as number;
          if (b === a || seen[b] === a) continue;
          seen[b] = a;
          const bx0 = B.x[b] as number;
          const by0 = B.y[b] as number;
          const gxm = Math.max(0, Math.max(ax0, bx0) - Math.min(ax1, bx0 + (B.w[b] as number))) * cm;
          const gym = Math.max(0, Math.max(ay0, by0) - Math.min(ay1, by0 + (B.h[b] as number))) * cm;
          if (gxm * gxm + gym * gym <= gapM * gapM) found.push(b);
        }
      }
    found.sort((p, q) => p - q);
    if (m + found.length > cap) {
      cap = Math.max(cap * 2, m + found.length);
      const grow = <T extends Int32Array | Float32Array>(old: T, make: (n: number) => T): T => {
        const nw = make(cap);
        nw.set(old.subarray(0, m));
        return nw;
      };
      item = grow(item, (n) => new Int32Array(n));
      ux = grow(ux, (n) => new Float32Array(n));
      uy = grow(uy, (n) => new Float32Array(n));
      w = grow(w, (n) => new Float32Array(n));
    }
    for (let f = 0; f < found.length; f++) {
      const b = found[f] as number;
      const bx0 = B.x[b] as number;
      const by0 = B.y[b] as number;
      const bx1 = bx0 + (B.w[b] as number);
      const by1 = by0 + (B.h[b] as number);
      const gxm = Math.max(0, Math.max(ax0, bx0) - Math.min(ax1, bx1)) * cm;
      const gym = Math.max(0, Math.max(ay0, by0) - Math.min(ay1, by1)) * cm;
      const gap = Math.sqrt(gxm * gxm + gym * gym);
      const dx = (bx0 + bx1) / 2 - acx;
      const dy = (by0 + by1) / 2 - acy;
      const len = Math.sqrt(dx * dx + dy * dy);
      item[m] = b;
      ux[m] = len > 0 ? dx / len : 0;
      uy[m] = len > 0 ? dy / len : 0;
      w[m] = 1 - gap / (gapM + cm);
      m++;
    }
  }
  start[nb] = m;
  return { start, item: item.slice(0, m), ux: ux.slice(0, m), uy: uy.slice(0, m), w: w.slice(0, m) };
}

/** Wind factor for spreading along unit direction (ux, uy): downwind faster, upwind slower (GDD 5, 7). */
function windFactor(s: SimState, ux: number, uy: number): number {
  const e = s.env;
  if (e.windSpeed <= 0) return 1;
  const ws = Math.min(1, e.windSpeed / FIRE.windRefMps);
  const dot = ux * cosU(e.windDir) + uy * sinU(e.windDir);
  return dot >= 0 ? 1 + (FIRE.downwindFactor - 1) * dot * ws : 1 + (FIRE.upwindFactor - 1) * -dot * ws;
}

/**
 * Sets building b on fire (intact or damaged only); garrisons are thrown out and the building cannot be held
 * any more. `spread`: caught from a neighbour (radio). Returns true if it caught fire.
 */
export function igniteBuilding(s: SimState, b: number, spread: boolean): boolean {
  const F = s.fires;
  if (b < 0 || b >= F.bState.length || (F.bState[b] as number) >= BS_BURNING) return false;
  F.prepare(s);
  F.bState[b] = BS_BURNING;
  F.bFuel[b] = FIRE.burnDurationS;
  F.bList[F.bCount++] = b;
  F.used = true;
  F.dirty = true;
  F.version++;
  const O = s.orders;
  O.integrity[b] = 0;
  if ((O.garrisonCount[b] as number) > 0) evict(s, b);
  if (spread) {
    const B = s.map.buildings;
    const x = ((B.x[b] as number) + (B.w[b] as number) / 2) * CELL_SIZE_M;
    const y = ((B.y[b] as number) + (B.h[b] as number) / 2) * CELL_SIZE_M;
    pushRadio(s, RE.fireSpreading, x, y, F.bCount);
  }
  return true;
}

/** Ground fire in fire cell c for at least `fuelS` seconds (vegetation burns longer). */
export function igniteGround(s: SimState, c: number, fuelS: number): void {
  const F = s.fires;
  F.prepare(s);
  const kind = F.cellKind[c] as number;
  if (kind === CK_NONE || kind === CK_BUILDING) return;
  // Burnt vegetation (fuel < 0) only takes a short fire.
  const fuel =
    kind === CK_VEG && (F.gFuel[c] as number) === 0 ? Math.max(fuelS, FIRE.vegetationBurnS) : fuelS;
  if ((F.gFuel[c] as number) > 0) {
    F.gFuel[c] = Math.max(F.gFuel[c] as number, fuel);
    return;
  }
  if (F.gCount >= F.gList.length) return;
  F.gFuel[c] = fuel;
  F.gList[F.gCount++] = c;
  F.used = true;
  F.dirty = true;
}

/** Incendiary hit (burnArea): ground fires within r, buildings in the area catch fire with a chance. */
export function igniteArea(s: SimState, x: number, y: number, r: number): void {
  const F = s.fires;
  F.prepare(s);
  const cm = F.cellM;
  const x0 = F.cellAt(x - r, y - r);
  const x1 = F.cellAt(x + r, y + r);
  const side = F.side;
  const gx0 = x0 % side;
  const gy0 = (x0 - gx0) / side;
  const gx1 = x1 % side;
  const gy1 = (x1 - gx1) / side;
  const r2 = (r + cm / 2) * (r + cm / 2);
  for (let gy = gy0; gy <= gy1; gy++) {
    const dy = (gy + 0.5) * cm - y;
    for (let gx = gx0; gx <= gx1; gx++) {
      const dx = (gx + 0.5) * cm - x;
      if (dx * dx + dy * dy > r2) continue;
      const c = gy * side + gx;
      if (F.cellKind[c] === CK_BUILDING) {
        const b = F.cellBuilding[c] as number;
        if ((F.bState[b] as number) < BS_BURNING && s.env.rng.nextFloat() < FIRE.incendiaryBuildingChance)
          igniteBuilding(s, b, false);
      } else igniteGround(s, c, FIRE.groundBurnS);
    }
  }
}

/** Explosion at (x, y) with radius r: buildings in reach are damaged and may catch fire. */
export function blastBuildings(s: SimState, x: number, y: number, r: number): void {
  const F = s.fires;
  F.prepare(s);
  const cm = F.cellM;
  const side = F.side;
  const c0 = F.cellAt(x - r, y - r);
  const c1 = F.cellAt(x + r, y + r);
  const gx0 = c0 % side;
  const gy0 = (c0 - gx0) / side;
  const gx1 = c1 % side;
  const gy1 = (c1 - gx1) / side;
  const r2 = (r + cm / 2) * (r + cm / 2);
  for (let gy = gy0; gy <= gy1; gy++) {
    const dy = (gy + 0.5) * cm - y;
    for (let gx = gx0; gx <= gx1; gx++) {
      const dx = (gx + 0.5) * cm - x;
      const c = gy * side + gx;
      if (F.cellKind[c] !== CK_BUILDING || dx * dx + dy * dy > r2) continue;
      const b = F.cellBuilding[c] as number;
      const st = F.bState[b] as number;
      if (st >= BS_BURNING) continue;
      if (st === BS_INTACT) {
        F.bState[b] = BS_DAMAGED;
        F.version++;
        F.used = true;
      }
      if (s.env.rng.nextFloat() < FIRE.explosionIgniteChance) igniteBuilding(s, b, false);
    }
  }
}

/** Puts out everything at once (tests, scenario resets). */
export function extinguishAll(s: SimState): void {
  const F = s.fires;
  for (let k = 0; k < F.bCount; k++) F.bState[F.bList[k] as number] = BS_DAMAGED;
  for (let k = 0; k < F.gCount; k++) F.gFuel[F.gList[k] as number] = 0;
  F.bCount = 0;
  F.gCount = 0;
  F.dirty = true;
  F.version++;
}

function spreadBuildings(s: SimState): void {
  const F = s.fires;
  const rng = s.env.rng;
  const base = FIRE.spreadPerS * s.env.fireSpread;
  const n0 = F.bCount;
  for (let k = 0; k < n0; k++) {
    const b = F.bList[k] as number;
    F.bFuel[b] = (F.bFuel[b] as number) - 1;
    const end = F.nbStart[b + 1] as number;
    for (let q = F.nbStart[b] as number; q < end; q++) {
      const o = F.nbItem[q] as number;
      if ((F.bState[o] as number) >= BS_BURNING) continue;
      const p = base * windFactor(s, F.nbUx[q] as number, F.nbUy[q] as number) * (F.nbW[q] as number);
      if (rng.nextFloat() < p) igniteBuilding(s, o, true);
    }
  }
  // Burnt out: ruins (order of the rest kept).
  let m = 0;
  for (let k = 0; k < F.bCount; k++) {
    const b = F.bList[k] as number;
    if (k < n0 && (F.bFuel[b] as number) <= 0) {
      F.bState[b] = BS_RUIN;
      F.bFuel[b] = 0;
      F.version++;
      F.dirty = true;
      continue;
    }
    F.bList[m++] = b;
  }
  F.bCount = m;
}

function spreadGround(s: SimState): void {
  const F = s.fires;
  const rng = s.env.rng;
  const side = F.side;
  const veg = FIRE.vegetationSpreadPerS * s.env.fireSpread;
  const toB = FIRE.groundToBuildingPerS * s.env.fireSpread;
  const n0 = F.gCount;
  for (let k = 0; k < n0; k++) {
    const c = F.gList[k] as number;
    F.gFuel[c] = (F.gFuel[c] as number) - 1;
    const cx = c % side;
    const cy = (c - cx) / side;
    for (let d = 0; d < 8; d++) {
      const x = cx + (NX[d] as number);
      const y = cy + (NY[d] as number);
      if (x < 0 || y < 0 || x >= side || y >= side) continue;
      const o = y * side + x;
      const kind = F.cellKind[o] as number;
      const diag = d & 1 ? INV_SQRT2 : 1;
      if (kind === CK_VEG && F.gFuel[o] === 0) {
        if (rng.nextFloat() < veg * windFactor(s, (NX[d] as number) * diag, (NY[d] as number) * diag))
          igniteGround(s, o, FIRE.vegetationBurnS);
      } else if (kind === CK_BUILDING) {
        const b = F.cellBuilding[o] as number;
        if ((F.bState[b] as number) >= BS_BURNING) continue;
        if (rng.nextFloat() < toB * windFactor(s, (NX[d] as number) * diag, (NY[d] as number) * diag))
          igniteBuilding(s, b, true);
      }
    }
  }
  let m = 0;
  for (let k = 0; k < F.gCount; k++) {
    const c = F.gList[k] as number;
    if ((F.gFuel[c] as number) <= 0) {
      // Vegetation stays burnt (-1): no spread into it again.
      F.gFuel[c] = F.cellKind[c] === CK_VEG ? -1 : 0;
      F.dirty = true;
      continue;
    }
    F.gList[m++] = c;
  }
  F.gCount = m;
}

const level = (fuel: number): number =>
  Math.min(255, Math.round((255 * Math.min(fuel, FIRE.fadeS)) / FIRE.fadeS));

/** Fire field, burning mask and smoke emission from the burning buildings and ground cells. */
function stamp(s: SimState): void {
  const F = s.fires;
  const side = F.side;
  const r = F.ratio;
  const n = s.n;
  const B = s.map.buildings;
  F.fire.fill(0);
  F.burning.fill(0);
  const smoke = F.smoke;
  const sp = FIRE.smokePerS / 255;
  for (let k = 0; k < F.bCount; k++) {
    const b = F.bList[k] as number;
    const v = level(F.bFuel[b] as number);
    const fx0 = Math.floor((B.x[b] as number) / r);
    const fy0 = Math.floor((B.y[b] as number) / r);
    const fx1 = Math.min(side - 1, Math.floor(((B.x[b] as number) + (B.w[b] as number) - 1) / r));
    const fy1 = Math.min(side - 1, Math.floor(((B.y[b] as number) + (B.h[b] as number) - 1) / r));
    for (let fy = fy0; fy <= fy1; fy++)
      for (let fx = fx0; fx <= fx1; fx++) {
        const c = fy * side + fx;
        if (v > (F.fire[c] as number)) F.fire[c] = v;
        smoke[c] = Math.min(255, (smoke[c] as number) + v * sp);
      }
  }
  const gs = sp * FIRE.groundSmokeShare;
  for (let k = 0; k < F.gCount; k++) {
    const c = F.gList[k] as number;
    const v = level(F.gFuel[c] as number);
    if (v > (F.fire[c] as number)) F.fire[c] = v;
    smoke[c] = Math.min(255, (smoke[c] as number) + v * gs);
    const fx = c % side;
    const fy = (c - fx) / side;
    for (let y = fy * r; y < Math.min(n, (fy + 1) * r); y++)
      for (let x = fx * r; x < Math.min(n, (fx + 1) * r); x++)
        if (s.terrainWalk[y * n + x]) F.burning[y * n + x] = 1;
  }
  if (F.bCount > 0 || F.gCount > 0) F.smokeActive = true;
}

/** Ground fires burn spores, mycelium and contaminated ground in their cells (corpses: fire-damage.ts). */
function burnContents(s: SimState): void {
  const F = s.fires;
  const h = s.hazards;
  if (h.active) {
    const cells = h.cells;
    for (let k = 0; k < F.gCount; k++) {
      const c = F.gList[k] as number;
      for (let q = 0; q < BURN_LAYERS.length; q++) {
        const i = (BURN_LAYERS[q] as number) * cells + c;
        h.level[i] = Math.max(0, (h.level[i] as number) - ENVIRONMENT.burnClear);
      }
    }
  }
}

function decaySmoke(F: Fires): void {
  const d = FIRE.smokeDecayPerS;
  const sm = F.smoke;
  let any = false;
  for (let c = 0; c < sm.length; c++) {
    const v = sm[c] as number;
    if (v <= 0) continue;
    const nv = v > d ? v - d : 0;
    sm[c] = nv;
    if (nv > 0) any = true;
  }
  F.smokeActive = any;
}

/** Fire system, once per second (offset from the environment step). */
export function updateFires(s: SimState, tick: number): void {
  const F = s.fires;
  if (tick % SEC !== FIRE_PHASE) return;
  if (F.bCount === 0 && F.gCount === 0 && !F.smokeActive && !F.dirty) return;
  F.prepare(s);
  if (F.smokeActive) decaySmoke(F);
  if (F.bCount > 0) spreadBuildings(s);
  if (F.gCount > 0) spreadGround(s);
  if (F.bCount > 0 || F.gCount > 0 || F.dirty) {
    stamp(s);
    F.dirty = false;
  }
  if (F.gCount > 0) burnContents(s);
}
export const FIRE_PHASE = 5;

/** Overlay grid 0..255 per fire cell: 'fire' intensity or 'smoke' density. */
export function fireField(F: Fires, kind: 'fire' | 'smoke'): Uint8Array {
  if (kind === 'fire') return F.fire.slice();
  const out = new Uint8Array(F.smoke.length);
  for (let c = 0; c < out.length; c++) out[c] = Math.min(255, Math.round(F.smoke[c] as number));
  return out;
}
