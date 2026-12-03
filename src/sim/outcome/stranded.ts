// Stranded victory (decision 2026-12-03, ZAR-style), active in every mission after the outbreak: when at least one human lives and no zombie can
// reach a human any more (at least one zombie left; terrain components; walls, gates and barricades count as breakable) and no human was
// attacked, infected or killed for STRANDED.holdS, all zombies die and the mission is won.
// Threats besides zombies: incubating civilians, corpses that will rise, infected soldiers, infected open manholes
// (parasitic spawns) and sewer users while open manholes link their component with one holding humans.
import { TICK_RATE } from '../../core/loop';
import { STRANDED } from '../../data/scoring';
import { TF_SEWER, TYPE_FLAGS } from '../horde/zombie-traits';
import type { SimState } from '../state';

const HUMAN = 1;
const HOLE = 2;

/** Marks the components holding healthy humans. Returns false if there are none. */
function markHumans(s: SimState): boolean {
  const { label, mark } = s.reach;
  const n = s.n;
  let any = false;
  const c = s.civilians;
  const turn = s.ct.turnTick;
  for (let j = 0; j < c.highWater; j++) {
    if (!c.alive[j] || (turn[j] as number) >= 0) continue;
    const l = label[c.cell[j] as number] as number;
    if (l < 0) continue;
    mark[l] = (mark[l] as number) | HUMAN;
    any = true;
  }
  const p = s.units.pool;
  const B = s.map.buildings;
  for (let u = 0; u < p.highWater; u++) {
    if (!p.alive[u]) continue;
    const b = s.units.garrison[u] as number;
    if (b < 0) {
      const l = label[p.cell[u] as number] as number;
      if (l >= 0) {
        mark[l] = (mark[l] as number) | HUMAN;
        any = true;
      }
      continue;
    }
    // Garrison: every component touching the building.
    const x0 = (B.x[b] as number) - 1;
    const y0 = (B.y[b] as number) - 1;
    const x1 = (B.x[b] as number) + (B.w[b] as number);
    const y1 = (B.y[b] as number) + (B.h[b] as number);
    for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) {
      const edge = y === y0 || y === y1;
      for (let x = x0; x <= x1; x += edge ? 1 : x1 - x0) {
        if (x < 0 || x >= n) continue;
        const l = label[y * n + x] as number;
        if (l < 0) continue;
        mark[l] = (mark[l] as number) | HUMAN;
        any = true;
      }
    }
  }
  return any;
}

function hit(label: Int32Array, mark: Uint8Array, cell: number): boolean {
  const l = label[cell] as number;
  return l >= 0 && ((mark[l] as number) & HUMAN) !== 0;
}

const SCAN_NO_HUMANS = -1;
const SCAN_CUT_OFF = 0;
const SCAN_REACHABLE = 1;

/** Reachability scan; SCAN_NO_HUMANS when nobody is left to reach (never a stranded victory). Allocation-free. */
function scanReach(s: SimState): number {
  const { label, mark } = s.reach;
  mark.fill(0, 0, s.reach.count);
  if (!markHumans(s)) return SCAN_NO_HUMANS;
  const U = s.units;
  for (let u = 0; u < U.pool.highWater; u++)
    if (U.pool.alive[u] && (U.infCount[u] as number) > 0) return SCAN_REACHABLE;
  const c = s.civilians;
  for (let j = 0; j < c.highWater; j++)
    if (c.alive[j] && (s.ct.turnTick[j] as number) >= 0 && hit(label, mark, c.cell[j] as number))
      return SCAN_REACHABLE;
  const d = s.corpses;
  for (let k = 0; k < d.pool.highWater; k++)
    if (
      d.pool.alive[k] &&
      (d.riseTick[k] as number) >= 0 &&
      hit(label, mark, s.cellOf(d.pool.posX[k] as number, d.pool.posY[k] as number))
    )
      return SCAN_REACHABLE;
  // Sewer: open manholes mark their component; a human component with one is reachable through the tunnels.
  const sw = s.sewer;
  const ms = s.map.sewer;
  const parasitic = s.outbreak.started && s.outbreak.spec.routes.includes('sewer');
  let humanHole = false;
  for (let m = 0; m < sw.count; m++) {
    if (!sw.open(m)) continue;
    const l = label[s.cellOf(ms.x[m] as number, ms.y[m] as number)] as number;
    if (l < 0) continue;
    if ((mark[l] as number) & HUMAN) {
      if (parasitic && sw.infected[m]) return SCAN_REACHABLE;
      humanHole = true;
    }
    mark[l] = (mark[l] as number) | HOLE;
  }
  const z = s.zombies;
  for (let i = 0; i < z.highWater; i++) {
    if (!z.alive[i]) continue;
    const l = label[z.cell[i] as number] as number;
    if (l < 0) continue;
    const m = mark[l] as number;
    if (m & HUMAN) return SCAN_REACHABLE;
    if (humanHole && m & HOLE && (TYPE_FLAGS[z.kind[i] as number] as number) & TF_SEWER)
      return SCAN_REACHABLE;
  }
  return SCAN_CUT_OFF;
}

/** True while some zombie (or pending zombie) shares a component with a human. */
export function humansReachable(s: SimState): boolean {
  return scanReach(s) === SCAN_REACHABLE;
}

/** Every STRANDED.checkEveryTicks after the outbreak: refreshes strandedSince (-1 while a human is reachable). */
export function updateStranded(s: SimState, tick: number): void {
  const r = s.result;
  if (tick % STRANDED.checkEveryTicks !== 0) return;
  // Without any zombie left the horde is not stranded but gone (eradication objective).
  // Without any living human nothing is saved: no stranded state, the counter stays off.
  if (!s.outbreak.started || s.zombies.count === 0 || scanReach(s) !== SCAN_CUT_OFF) {
    r.strandedSince = -1;
    return;
  }
  if (r.strandedSince < 0) r.strandedSince = tick;
}

/** Hold time reached: counted from the later of stranding and the last harm to a human. */
export function strandedProgress(s: SimState, tick: number): number {
  const r = s.result;
  if (r.strandedSince < 0) return 0;
  const from = Math.max(r.strandedSince, r.lastHarm);
  return Math.min(1, Math.max(0, (tick - from) / (STRANDED.holdS * TICK_RATE)));
}

/** The horde starves: every zombie dies without a corpse, pending risers stay down. */
export function starveHorde(s: SimState): void {
  const z = s.zombies;
  for (let i = 0; i < z.highWater; i++) {
    if (!z.alive[i]) continue;
    const c = z.cell[i] as number;
    s.zombieCells[c] = (s.zombieCells[c] as number) - 1;
    s.outbreak.onZombieKilled(i, s.tick);
    z.release(i);
  }
  const d = s.corpses;
  for (let k = 0; k < d.pool.highWater; k++) if (d.pool.alive[k]) d.riseTick[k] = -1;
}
