// Light and sight (GDD 5 Tag und Nacht): light level 0..255 per 8 m cell from daylight, street lights and lit
// buildings (only while the grid is up), fires and muzzle flashes. Sight factor per cell = weather sight x light
// (night without light: nightSightNoLight) x smoke. Recomputed once per second; uniform (1 everywhere) in free mode
// without smoke, so combat skips the lookups.
import { TICK_RATE } from '../../core/loop';
import { CELL_SIZE_M } from '../../core/types/map';
import { ENVIRONMENT } from '../../data/pathogens/families';
import { DAY_NIGHT, FIRE } from '../../data/weather';
import type { SimState } from '../state';

const SEC = TICK_RATE;
const LIGHT_PHASE = 10;

export class LightField {
  readonly cellM = ENVIRONMENT.cellM;
  readonly side: number;
  /** Light 0..255 per cell (255 = daylight). */
  readonly light: Uint8Array;
  /** Sight factor per cell (weather x light x smoke). */
  readonly vis: Float32Array;
  /** Static grid light: street lights and lit windows (built on first use; left out of saves with baseReady). */
  readonly base: Uint8Array;
  readonly baseReady = new Uint8Array(1);
  /** light = 255 and vis = 1 everywhere. */
  uniform = true;

  constructor(s: SimState) {
    this.side = Math.ceil(s.sizeM / this.cellM);
    const cells = this.side * this.side;
    this.light = new Uint8Array(cells).fill(255);
    this.vis = new Float32Array(cells).fill(1);
    this.base = new Uint8Array(cells);
  }

  /** Builds the static grid light once. */
  prepare(s: SimState): void {
    if (this.baseReady[0]) return;
    this.baseReady[0] = 1;
    this.base.fill(0);
    s.fires.prepare(s);
    const cells = this.base.length;
    const R = s.map.roads;
    const sp = DAY_NIGHT.streetLightSpacingM;
    for (let e = 0; e < R.edgeCount; e++) {
      const a = R.edgeA[e] as number;
      const b = R.edgeB[e] as number;
      const ax = R.nodeX[a] as number;
      const ay = R.nodeY[a] as number;
      const dx = (R.nodeX[b] as number) - ax;
      const dy = (R.nodeY[b] as number) - ay;
      const len = Math.sqrt(dx * dx + dy * dy);
      for (let t = sp / 2; t < len; t += sp)
        stampDisc(
          this,
          this.base,
          ax + (dx * t) / len,
          ay + (dy * t) / len,
          DAY_NIGHT.streetLightRadiusM,
          DAY_NIGHT.streetLight,
        );
    }
    const kind = s.fires.cellBuilding;
    for (let c = 0; c < cells; c++)
      if ((kind[c] as number) >= 0 && (this.base[c] as number) < DAY_NIGHT.buildingLight)
        this.base[c] = DAY_NIGHT.buildingLight;
  }

  /** Sight factor at (x, y) in meters. */
  visAt(x: number, y: number): number {
    if (this.uniform) return 1;
    const side = this.side;
    const cx = Math.min(side - 1, Math.max(0, Math.floor(x / this.cellM)));
    const cy = Math.min(side - 1, Math.max(0, Math.floor(y / this.cellM)));
    return this.vis[cy * side + cx] as number;
  }

  /** Light 0..255 at (x, y) in meters. */
  lightAt(x: number, y: number): number {
    const side = this.side;
    const cx = Math.min(side - 1, Math.max(0, Math.floor(x / this.cellM)));
    const cy = Math.min(side - 1, Math.max(0, Math.floor(y / this.cellM)));
    return this.light[cy * side + cx] as number;
  }

  scratch(): ArrayBufferView[] {
    return [this.baseReady, this.base];
  }

  hashArrays(): ArrayBufferView[] {
    return [this.light, this.vis, Int32Array.of(this.uniform ? 1 : 0)];
  }
}

/** Raises `grid` to at most `value` within r of (x, y), linear falloff to the edge. */
function stampDisc(L: LightField, grid: Uint8Array, x: number, y: number, r: number, value: number): void {
  const cm = L.cellM;
  const side = L.side;
  const x0 = Math.max(0, Math.floor((x - r) / cm));
  const x1 = Math.min(side - 1, Math.floor((x + r) / cm));
  const y0 = Math.max(0, Math.floor((y - r) / cm));
  const y1 = Math.min(side - 1, Math.floor((y + r) / cm));
  for (let gy = y0; gy <= y1; gy++) {
    const dy = (gy + 0.5) * cm - y;
    for (let gx = x0; gx <= x1; gx++) {
      const dx = (gx + 0.5) * cm - x;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > r) continue;
      const v = Math.round(value * (1 - (0.5 * d) / r));
      const c = gy * side + gx;
      if (v > (grid[c] as number)) grid[c] = v;
    }
  }
}

/** Once per second: light and sight factors. */
export function updateLight(s: SimState, tick: number): void {
  if (tick % SEC !== LIGHT_PHASE) return;
  const L = s.light;
  const e = s.env;
  const F = s.fires;
  const light = L.light;
  const vis = L.vis;
  if (!e.active && !F.smokeActive) {
    if (!L.uniform) {
      light.fill(255);
      vis.fill(1);
      L.uniform = true;
    }
    return;
  }
  const day = Math.round(e.daylight * 255);
  if (day >= 255) light.fill(255);
  else {
    L.prepare(s);
    const base = L.base;
    if (e.gridPowered) for (let c = 0; c < light.length; c++) light[c] = Math.max(day, base[c] as number);
    else light.fill(day);
    const B = s.map.buildings;
    const cm = CELL_SIZE_M;
    const fr = DAY_NIGHT.fireLightRadiusM;
    for (let k = 0; k < F.bCount; k++) {
      const b = F.bList[k] as number;
      const w = (B.w[b] as number) * cm;
      const h = (B.h[b] as number) * cm;
      const v = (DAY_NIGHT.fireLight * Math.min(F.bFuel[b] as number, FIRE.fadeS)) / FIRE.fadeS;
      stampDisc(
        L,
        light,
        (B.x[b] as number) * cm + w / 2,
        (B.y[b] as number) * cm + h / 2,
        fr + Math.max(w, h) / 2,
        v,
      );
    }
    const side = F.side;
    for (let k = 0; k < F.gCount; k++) {
      const c = F.gList[k] as number;
      const gx = c % side;
      const gy = (c - gx) / side;
      const v = (DAY_NIGHT.fireLight * (F.fire[c] as number)) / 255;
      stampDisc(L, light, (gx + 0.5) * F.cellM, (gy + 0.5) * F.cellM, fr / 2, v);
    }
    const U = s.units;
    const p = U.pool;
    for (let u = 0; u < p.highWater; u++) {
      if (!p.alive[u] || (U.lastShot[u] as number) < 0 || tick - (U.lastShot[u] as number) > SEC) continue;
      stampDisc(
        L,
        light,
        p.posX[u] as number,
        p.posY[u] as number,
        DAY_NIGHT.muzzleLightRadiusM,
        DAY_NIGHT.muzzleLight,
      );
    }
  }
  const ws = e.active ? e.sight : 1;
  const ns = DAY_NIGHT.nightSightNoLight;
  const sm = F.smoke;
  const sf = (1 - FIRE.smokeSightFactor) / 255;
  for (let c = 0; c < vis.length; c++)
    vis[c] = ws * (ns + ((1 - ns) * (light[c] as number)) / 255) * (1 - sf * (sm[c] as number));
  L.uniform = false;
}

/** Overlay grid 0..255 per cell (copy of the light field). */
export function lightField(L: LightField): Uint8Array {
  return L.light.slice();
}
