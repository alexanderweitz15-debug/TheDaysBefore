// Sewer (GDD 7, GDD 8 parasitic): manholes from map.sewer. Sewer users (rats, larva swarms) travel along unsealed
// tunnels and exit where most humans are; parasitic outbreaks spawn from infected manholes and spread the
// infection through the tunnels. Engineers seal manholes (SealManhole: cost on the command, work on site).
import { TICK_RATE } from '../../core/loop';
import type { SewerView } from '../../core/types/research';
import { ZOMBIE_MOVEMENT } from '../../data/agents/horde';
import { SEWER } from '../../data/pathogens/families';
import { UT_BUILD } from '../combat/units';
import { R } from '../economy/economy';
import { spawnZombie, ZT_LARVA, ZT_RAT } from '../horde/zombie-traits';
import type { SimState } from '../state';

/** SewerView.infested contract (core/types/research.ts): infected traffic within the window. */
const INFESTED_TICKS = SEWER.infestedWindowS * TICK_RATE;

export class Sewer {
  readonly count: number;
  /** CSR adjacency over the tunnel graph. */
  readonly adjStart: Int32Array;
  readonly adj: Int32Array;
  /** 0 open, 1 sealing (paid, engineers needed), 2 sealed. */
  readonly sealState: Uint8Array;
  readonly sealProgress: Float32Array;
  readonly infected: Uint8Array;
  /** Tick of the last infected sewer traffic (trip or spawn) per manhole, -1 never. */
  readonly trafficAt: Int32Array;
  /** BFS scratch. */
  private readonly queue: Int32Array;
  private readonly depth: Int16Array;
  /** Version for the UI (seal state or infection changed). */
  version = 0;

  constructor(s: SimState) {
    const sw = s.map.sewer;
    const n = sw.manholeCount;
    this.count = n;
    const deg = new Int32Array(n + 1);
    for (let e = 0; e < sw.edgeCount; e++) {
      const a = (sw.edgeA[e] as number) + 1;
      const b = (sw.edgeB[e] as number) + 1;
      deg[a] = (deg[a] as number) + 1;
      deg[b] = (deg[b] as number) + 1;
    }
    for (let i = 0; i < n; i++) deg[i + 1] = (deg[i + 1] as number) + (deg[i] as number);
    this.adjStart = deg;
    this.adj = new Int32Array(2 * sw.edgeCount);
    const fill = deg.slice(0, n);
    for (let e = 0; e < sw.edgeCount; e++) {
      const a = sw.edgeA[e] as number;
      const b = sw.edgeB[e] as number;
      const fa = fill[a] as number;
      const fb = fill[b] as number;
      this.adj[fa] = b;
      fill[a] = fa + 1;
      this.adj[fb] = a;
      fill[b] = fb + 1;
    }
    this.sealState = new Uint8Array(n);
    this.sealProgress = new Float32Array(n);
    this.infected = new Uint8Array(n);
    this.trafficAt = new Int32Array(n).fill(-1);
    this.queue = new Int32Array(n);
    this.depth = new Int16Array(n);
  }

  open(m: number): boolean {
    return this.sealState[m] !== 2;
  }

  /** Nearest manhole within r of (x, y) (open ones only with `openOnly`), -1 none. */
  nearest(s: SimState, x: number, y: number, r: number, openOnly: boolean): number {
    const sw = s.map.sewer;
    let best = -1;
    let bestD = r * r;
    for (let m = 0; m < this.count; m++) {
      if (openOnly && !this.open(m)) continue;
      const dx = (sw.x[m] as number) - x;
      const dy = (sw.y[m] as number) - y;
      const d = dx * dx + dy * dy;
      if (d < bestD || (d === bestD && best < 0)) {
        best = m;
        bestD = d;
      }
    }
    return best;
  }

  /** Open manholes within maxHops of `from` through open ones; the exit with the most humans around (-1 none). */
  exitFrom(s: SimState, from: number): number {
    const q = this.queue;
    const depth = this.depth;
    depth.fill(-1);
    let head = 0;
    let tail = 0;
    q[tail++] = from;
    depth[from] = 0;
    const h = s.civilianHash;
    const sw = s.map.sewer;
    let best = -1;
    let bestN = 0;
    while (head < tail) {
      const m = q[head++] as number;
      const d = depth[m] as number;
      if (m !== from) {
        const cx = h.coord(sw.x[m] as number);
        const cy = h.coord(sw.y[m] as number);
        const k = h.windowCount(
          Math.max(0, cx - 1),
          Math.max(0, cy - 1),
          Math.min(h.side - 1, cx + 1),
          Math.min(h.side - 1, cy + 1),
        );
        if (k > bestN) {
          best = m;
          bestN = k;
        }
      }
      if (d >= SEWER.maxHops) continue;
      for (let k = this.adjStart[m] as number; k < (this.adjStart[m + 1] as number); k++) {
        const o = this.adj[k] as number;
        if ((depth[o] as number) >= 0 || !this.open(o)) continue;
        depth[o] = d + 1;
        q[tail++] = o;
      }
    }
    return best;
  }

  hashArrays(): ArrayBufferView[] {
    return [this.sealState, this.sealProgress, this.infected, this.trafficAt];
  }
}

/** Moves zombie i onto a free walkable cell near (x, y); false if there is no room within 3 cells. */
function relocate(s: SimState, i: number, x: number, y: number): boolean {
  const n = s.n;
  const c0 = s.cellOf(x, y);
  const cx = c0 % n;
  const cy = (c0 - cx) / n;
  for (let r = 0; r <= 3; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const xx = cx + dx;
        const yy = cy + dy;
        if (xx < 0 || yy < 0 || xx >= n || yy >= n) continue;
        const c = yy * n + xx;
        if (!s.zombieWalk[c] || (s.zombieCells[c] as number) >= ZOMBIE_MOVEMENT.maxPerCell) continue;
        const z = s.zombies;
        const old = z.cell[i] as number;
        s.zombieCells[old] = (s.zombieCells[old] as number) - 1;
        s.zombieCells[c] = (s.zombieCells[c] as number) + 1;
        z.cell[i] = c;
        z.posX[i] = Math.fround((xx + 0.5) * s.cellM);
        z.posY[i] = Math.fround((yy + 0.5) * s.cellM);
        return true;
      }
    }
  }
  return false;
}

/** Sewer user i next to an open manhole travels to the exit with the most humans around. */
export function sewerTrip(s: SimState, i: number): boolean {
  const sw = s.sewer;
  if (sw.count === 0) return false;
  const z = s.zombies;
  const from = sw.nearest(s, z.posX[i] as number, z.posY[i] as number, SEWER.entryRadiusM, true);
  if (from < 0) return false;
  const to = sw.exitFrom(s, from);
  if (to < 0) return false;
  if (!relocate(s, i, s.map.sewer.x[to] as number, s.map.sewer.y[to] as number)) return false;
  if (!sw.infected[from] || !sw.infected[to]) sw.version++;
  sw.infected[from] = 1;
  sw.infected[to] = 1;
  sw.trafficAt[from] = s.tick;
  sw.trafficAt[to] = s.tick;
  s.codex.unlock(s, 'sewer');
  return true;
}

/** Outbreak start: the manhole nearest to patient zero carries the infection (sewer families). */
export function seedSewer(s: SimState, x: number, y: number): void {
  const sw = s.sewer;
  const m = sw.nearest(s, x, y, Number.POSITIVE_INFINITY, false);
  if (m < 0) return;
  sw.infected[m] = 1;
  sw.version++;
}

/** SealManhole: pays the cost and starts the work; engineers within sealRadiusM finish it. */
export function sealManhole(s: SimState, id: number): boolean {
  const sw = s.sewer;
  if (!Number.isInteger(id) || id < 0 || id >= sw.count || sw.sealState[id] !== 0) return false;
  const c = SEWER.sealCost;
  const e = s.eco;
  if (s.counters.budget < c.budget) return false;
  if (e.active && (e.amount[R.material] as number) < c.material) return false;
  s.counters.budget -= c.budget;
  if (e.active) e.amount[R.material] = (e.amount[R.material] as number) - c.material;
  sw.sealState[id] = 1;
  sw.version++;
  s.markExtended();
  s.codex.unlock(s, 'sewer');
  return true;
}

/** Engineer squad within r of (x, y). */
function engineersNear(s: SimState, x: number, y: number, r: number): boolean {
  const p = s.units.pool;
  for (let u = 0; u < p.highWater; u++) {
    if (!p.alive[u] || !UT_BUILD[p.kind[u] as number]) continue;
    const dx = (p.posX[u] as number) - x;
    const dy = (p.posY[u] as number) - y;
    if (dx * dx + dy * dy <= r * r) return true;
  }
  return false;
}

/** Once per second: sealing work; parasitic spawns and tunnel spread every spawnEveryS. */
export function updateSewer(s: SimState, tick: number): void {
  const sw = s.sewer;
  if (sw.count === 0 || tick % TICK_RATE !== 0) return;
  const xs = s.map.sewer.x;
  const ys = s.map.sewer.y;
  for (let m = 0; m < sw.count; m++) {
    if (sw.sealState[m] !== 1) continue;
    if (!engineersNear(s, xs[m] as number, ys[m] as number, SEWER.sealRadiusM)) continue;
    const p = (sw.sealProgress[m] as number) + 1 / SEWER.sealS;
    sw.sealProgress[m] = Math.min(1, p);
    if (p >= 1) {
      sw.sealState[m] = 2;
      sw.version++;
    }
  }
  const o = s.outbreak;
  if (!o.started || !o.spec.routes.includes('sewer')) return;
  const every = SEWER.spawnEveryS * TICK_RATE;
  if ((tick - o.startTick) % every !== 0 || tick === o.startTick) return;
  const mix = SEWER.spawnMix;
  const ratShare = mix.rat / (mix.rat + mix.larvaSwarm);
  for (let m = 0; m < sw.count; m++) {
    if (sw.infected[m] !== 1 || !sw.open(m)) continue;
    if (s.rng.nextFloat() < SEWER.spawnChance) {
      spawnZombie(s, xs[m] as number, ys[m] as number, s.rng.nextFloat() < ratShare ? ZT_RAT : ZT_LARVA);
      sw.trafficAt[m] = tick;
    }
    for (let k = sw.adjStart[m] as number; k < (sw.adjStart[m + 1] as number); k++) {
      const n = sw.adj[k] as number;
      if (sw.infected[n] === 0 && sw.open(n) && s.rng.nextFloat() < SEWER.spreadChance) sw.infected[n] = 2;
    }
  }
  // Fresh infections spawn from the next interval on.
  for (let m = 0; m < sw.count; m++)
    if (sw.infected[m] === 2) {
      sw.infected[m] = 1;
      sw.version++;
    }
}

export function sewerView(s: SimState): SewerView {
  const sw = s.sewer;
  const sealed: number[] = [];
  const sealing: number[] = [];
  const infested: number[] = [];
  for (let m = 0; m < sw.count; m++) {
    if (sw.sealState[m] === 2) sealed.push(m);
    else if (sw.sealState[m] === 1) sealing.push(m);
    const at = sw.trafficAt[m] as number;
    if (at >= 0 && s.tick - at < INFESTED_TICKS) infested.push(m);
  }
  return { sealed, sealing, infested };
}
