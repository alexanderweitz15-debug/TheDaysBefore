// Environment routes (GDD 7 Infektion, GDD 8 Umweltweg): hazard layers on an 8 m grid (spores, gas, contaminated
// ground, mycelium) plus the contaminated water level. Once per second the layers decay and the chemical leak
// emits; every tick a twentieth of the humans (slot order) is exposed: infection chance from the layers, gas
// damage. Puppeteer auras are marked on the same grid. Inactive (no work, no draws) until a layer is in use.
import { TICK_RATE } from '../../core/loop';
import { KEY_SITES } from '../../core/types/map';
import { ENVIRONMENT } from '../../data/pathogens/families';
import { UNIT_ENVIRONMENT, UNIT_TYPE_ORDER } from '../../data/units/present';
import { damageUnit, infectMember } from '../combat/unit-damage';
import { isHiding } from '../population/perception';
import type { SimState } from '../state';
import { infectCivilian, killCivilian, vaccineProtects } from './attack';

export const HZ_SPORES = 0;
export const HZ_GAS = 1;
export const HZ_GROUND = 2;
export const HZ_MYCELIUM = 3;
const LAYERS = 4;
const DECAY = [
  ENVIRONMENT.spores.decayPerS,
  ENVIRONMENT.gas.decayPerS,
  ENVIRONMENT.ground.decayPerS,
  ENVIRONMENT.mycelium.decayPerS,
];
const INFECT = [
  ENVIRONMENT.spores.infectPerS / 255,
  ENVIRONMENT.gas.infectPerS / 255,
  ENVIRONMENT.ground.infectPerS / 255,
  ENVIRONMENT.mycelium.infectPerS / 255,
];
const STAGGER = TICK_RATE;
const GAS_MASK = Uint8Array.from(UNIT_TYPE_ORDER, (t) => (UNIT_ENVIRONMENT.gasMasks.includes(t) ? 1 : 0));

export class Hazards {
  readonly cellM = ENVIRONMENT.cellM;
  readonly side: number;
  /** Levels 0..255 per layer (HZ_* order), layer-major. */
  readonly level: Float32Array;
  /** Per cell: puppeteer aura until this tick (exclusive). */
  readonly auraUntil: Int32Array;
  /** Contaminated water 0..1 (bacterial). */
  water = 0;
  /** Some layer may hold a nonzero level. */
  active = false;
  /** Chemical leak: emits until this tick, next puff at nextLeak. */
  leakUntil = -1;
  nextLeak = 0;
  /** Waterworks building centres (meters, x/y pairs). */
  readonly waterworks: Float32Array;

  constructor(s: SimState) {
    this.side = Math.ceil(s.sizeM / this.cellM);
    const cells = this.side * this.side;
    this.level = new Float32Array(cells * LAYERS);
    this.auraUntil = new Int32Array(cells);
    const B = s.map.buildings;
    const ww = KEY_SITES.indexOf('waterworks');
    const xy: number[] = [];
    for (let b = 0; b < B.count; b++) {
      if (B.keySite[b] !== ww) continue;
      xy.push(((B.x[b] as number) + (B.w[b] as number) / 2) * s.cellM);
      xy.push(((B.y[b] as number) + (B.h[b] as number) / 2) * s.cellM);
    }
    this.waterworks = Float32Array.from(xy);
  }

  get cells(): number {
    return this.side * this.side;
  }

  coord(m: number): number {
    const c = Math.floor(m / this.cellM);
    return c < 0 ? 0 : c >= this.side ? this.side - 1 : c;
  }

  cellAt(x: number, y: number): number {
    return this.coord(y) * this.side + this.coord(x);
  }

  at(layer: number, x: number, y: number): number {
    return this.level[layer * this.cells + this.cellAt(x, y)] as number;
  }

  /** Raises `layer` within `r` of (x, y) by `amount` (saturating at 255). */
  emit(layer: number, x: number, y: number, r: number, amount: number): void {
    if (amount <= 0) return;
    const { side, cellM, level } = this;
    const base = layer * this.cells;
    const x0 = this.coord(x - r);
    const x1 = this.coord(x + r);
    const y0 = this.coord(y - r);
    const y1 = this.coord(y + r);
    const r2 = (r + cellM / 2) * (r + cellM / 2);
    for (let gy = y0; gy <= y1; gy++) {
      const dy = (gy + 0.5) * cellM - y;
      for (let gx = x0; gx <= x1; gx++) {
        const dx = (gx + 0.5) * cellM - x;
        if (dx * dx + dy * dy > r2) continue;
        const c = base + gy * side + gx;
        level[c] = Math.min(255, (level[c] as number) + amount);
      }
    }
    this.active = true;
  }

  /** Lowers the layers in `mask` (bit per layer) within `r` of (x, y) by `amount`. Returns the amount removed. */
  clear(mask: number, x: number, y: number, r: number, amount: number): number {
    if (!this.active) return 0;
    const { side, cellM, level } = this;
    const x0 = this.coord(x - r);
    const x1 = this.coord(x + r);
    const y0 = this.coord(y - r);
    const y1 = this.coord(y + r);
    const r2 = (r + cellM / 2) * (r + cellM / 2);
    let removed = 0;
    for (let l = 0; l < LAYERS; l++) {
      if (!(mask & (1 << l))) continue;
      const base = l * this.cells;
      for (let gy = y0; gy <= y1; gy++) {
        const dy = (gy + 0.5) * cellM - y;
        for (let gx = x0; gx <= x1; gx++) {
          const dx = (gx + 0.5) * cellM - x;
          if (dx * dx + dy * dy > r2) continue;
          const c = base + gy * side + gx;
          const v = level[c] as number;
          if (v <= 0) continue;
          const nv = Math.max(0, v - amount);
          removed += v - nv;
          level[c] = nv;
        }
      }
    }
    return removed;
  }

  /** Marks the puppeteer aura around (x, y) for `ticks`. */
  aura(x: number, y: number, r: number, until: number): void {
    const { side, cellM } = this;
    const x0 = this.coord(x - r);
    const x1 = this.coord(x + r);
    const y0 = this.coord(y - r);
    const y1 = this.coord(y + r);
    for (let gy = y0; gy <= y1; gy++) {
      const dy = (gy + 0.5) * cellM - y;
      for (let gx = x0; gx <= x1; gx++) {
        const dx = (gx + 0.5) * cellM - x;
        if (dx * dx + dy * dy > r * r) continue;
        this.auraUntil[gy * side + gx] = until;
      }
    }
  }

  inAura(x: number, y: number, tick: number): boolean {
    return (this.auraUntil[this.cellAt(x, y)] as number) > tick;
  }

  /** Infection chance per second for a human at (x, y) from the layers (outdoors). */
  chanceAt(x: number, y: number): number {
    const c = this.cellAt(x, y);
    const n = this.cells;
    let p = 0;
    for (let l = 0; l < LAYERS; l++) {
      const v = this.level[l * n + c] as number;
      if (v > 0) p += v * (INFECT[l] as number);
    }
    return p;
  }

  /** Moves `layer` by one cell (sx, sy in -1..1) with the wind; what leaves the map is gone. */
  shift(layer: number, sx: number, sy: number): void {
    if (shiftGrid(this.level, layer * this.cells, this.side, sx, sy)) this.active = true;
  }

  hashArrays(): ArrayBufferView[] {
    return [this.level, this.auraUntil, Float64Array.of(this.water, this.leakUntil, this.nextLeak)];
  }
}

/**
 * Shifts the side x side grid at `base` in `a` by (sx, sy) cells in place (each -1..1); cells entering from the
 * edge are 0. Returns whether anything nonzero remains.
 */
export function shiftGrid(a: Float32Array, base: number, side: number, sx: number, sy: number): boolean {
  let any = false;
  const ys = sy > 0 ? side - 1 : 0;
  const ye = sy > 0 ? -1 : side;
  const yd = sy > 0 ? -1 : 1;
  const xs = sx > 0 ? side - 1 : 0;
  const xe = sx > 0 ? -1 : side;
  const xd = sx > 0 ? -1 : 1;
  for (let y = ys; y !== ye; y += yd) {
    const fy = y - sy;
    for (let x = xs; x !== xe; x += xd) {
      const fx = x - sx;
      const v = fx >= 0 && fy >= 0 && fx < side && fy < side ? (a[base + fy * side + fx] as number) : 0;
      a[base + y * side + x] = v;
      if (v > 0) any = true;
    }
  }
  return any;
}

/** Once per second: decay of all layers; the active flag drops when everything is clean. */
function decay(h: Hazards): void {
  const n = h.cells;
  const level = h.level;
  let any = false;
  for (let l = 0; l < LAYERS; l++) {
    const d = DECAY[l] as number;
    const end = (l + 1) * n;
    for (let c = l * n; c < end; c++) {
      const v = level[c] as number;
      if (v <= 0) continue;
      const nv = v > d ? v - d : 0;
      level[c] = nv;
      if (nv > 0) any = true;
    }
  }
  h.active = any;
}

/** Waterworks secured: any squad within secureRadiusM of a waterworks building. */
export function waterworksSecured(s: SimState): boolean {
  const ww = s.hazards.waterworks;
  const p = s.units.pool;
  const r = ENVIRONMENT.water.secureRadiusM;
  for (let k = 0; k < ww.length; k += 2) {
    const x = ww[k] as number;
    const y = ww[k + 1] as number;
    for (let u = 0; u < p.highWater; u++) {
      if (!p.alive[u]) continue;
      const dx = (p.posX[u] as number) - x;
      const dy = (p.posY[u] as number) - y;
      if (dx * dx + dy * dy <= r * r) return true;
    }
  }
  return false;
}

/** GDD 4 step 12 (environment part): leak, decay, exposure of civilians and squads. */
export function updateHazards(s: SimState, tick: number): void {
  const h = s.hazards;
  const o = s.outbreak;
  if (tick % TICK_RATE === 0) {
    if (h.leakUntil > tick && tick >= h.nextLeak) {
      const L = ENVIRONMENT.chemicalLeak;
      h.emit(HZ_GAS, o.x, o.y, L.radiusM, L.amount);
      s.codex.unlock(s, 'gas');
      h.nextLeak = tick + L.everyS * TICK_RATE;
    }
    if (h.active) decay(h);
    if (h.water > 0) h.water = Math.max(0, h.water - ENVIRONMENT.water.decayPerS);
  }
  if (!h.active && h.water <= 0) return;
  exposeCivilians(s, tick);
  exposeUnits(s, tick);
}

function exposeCivilians(s: SimState, tick: number): void {
  const h = s.hazards;
  const c = s.civilians;
  const turn = s.ct.turnTick;
  // Rain spreads it over water, heat speeds bacteria (GDD 7).
  const water = h.water * ENVIRONMENT.water.infectPerS * s.env.waterSpread * s.outbreak.envFactor;
  const gasDps = ENVIRONMENT.gas.dpsAtFull / 255;
  const gasBase = HZ_GAS * h.cells;
  for (let j = tick % STAGGER; j < c.highWater; j += STAGGER) {
    if (!c.alive[j]) continue;
    const x = c.posX[j] as number;
    const y = c.posY[j] as number;
    // Shelters and homes keep spores and gas out; tap water reaches everyone.
    const indoors = (s.ct.zone[j] as number) >= 0 || isHiding(s, j);
    if (!indoors && h.active) {
      const gas = h.level[gasBase + h.cellAt(x, y)] as number;
      if (gas > 0) {
        const hp = (c.hp[j] as number) - gas * gasDps;
        c.hp[j] = hp;
        if (hp <= 0) {
          killCivilian(s, j, true);
          continue;
        }
      }
    }
    if ((turn[j] as number) >= 0) continue;
    const p = (indoors || !h.active ? 0 : h.chanceAt(x, y) * o(s)) + water;
    if (p > 0 && s.rng.nextFloat() < p && !vaccineProtects(s, j)) infectCivilian(s, j);
  }
}

/** Research factor on environment infections (antibiotics). */
const o = (s: SimState): number => s.outbreak.infectFactor;

function exposeUnits(s: SimState, tick: number): void {
  const h = s.hazards;
  if (!h.active) return;
  const U = s.units;
  const p = U.pool;
  const gasDps = ENVIRONMENT.gas.dpsAtFull / 255;
  const gasBase = HZ_GAS * h.cells;
  for (let u = tick % STAGGER; u < p.highWater; u += STAGGER) {
    if (!p.alive[u] || (U.garrison[u] as number) >= 0) continue;
    if (GAS_MASK[p.kind[u] as number]) continue;
    const x = p.posX[u] as number;
    const y = p.posY[u] as number;
    const chance = h.chanceAt(x, y) * o(s);
    if (chance > 0 && s.rng.nextFloat() < chance && !s.research.protectsSoldier(s)) infectMember(s, u);
    const gas = h.level[gasBase + h.cellAt(x, y)] as number;
    if (gas > 0) damageUnit(s, u, gas * gasDps * (U.members[u] as number), true);
  }
}

const CLEAN_LAYERS = (1 << HZ_SPORES) | (1 << HZ_GAS) | (1 << HZ_GROUND);

/** CBRN squad at (x, y), once per second: removes spores, gas and contaminated ground; cleans the waterworks. */
export function decontaminate(s: SimState, x: number, y: number, strength: number): void {
  const h = s.hazards;
  const E = UNIT_ENVIRONMENT;
  h.clear(CLEAN_LAYERS, x, y, E.cbrnCleanRadiusM, E.cbrnCleanPerS * strength);
  if (h.water <= 0) return;
  const ww = h.waterworks;
  const r = E.cbrnWaterRadiusM;
  for (let k = 0; k < ww.length; k += 2) {
    const dx = (ww[k] as number) - x;
    const dy = (ww[k + 1] as number) - y;
    if (dx * dx + dy * dy > r * r) continue;
    h.water = Math.max(0, h.water - E.cbrnWaterCleanPerS * strength);
    return;
  }
}

/** Overlay grid 0..255 per hazard cell: spores, gas, contamination (ground and mycelium). */
export function hazardField(h: Hazards, kind: 'spores' | 'gas' | 'contamination'): Uint8Array {
  const n = h.cells;
  const out = new Uint8Array(n);
  const L = h.level;
  for (let c = 0; c < n; c++) {
    const v =
      kind === 'spores'
        ? (L[HZ_SPORES * n + c] as number)
        : kind === 'gas'
          ? (L[HZ_GAS * n + c] as number)
          : Math.max(L[HZ_GROUND * n + c] as number, L[HZ_MYCELIUM * n + c] as number);
    out[c] = Math.min(255, Math.round(v));
  }
  return out;
}
