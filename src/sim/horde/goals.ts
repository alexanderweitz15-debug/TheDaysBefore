// Zombie hunting goals (decision 2026-12-03, GDD 8 rules 2-3): every zombie follows one field to the nearest human.
// Seeds are the cells of healthy civilians, of squads in the open and the ring around garrisoned buildings. The
// field runs over terrain only, so walls, gates and barricades lie on the way (zombies press against them) while
// water and buildings separate. A new field starts when the set of coarse blocks holding humans changes (at most
// every goalMinIntervalTicks) or after goalRefreshTicks; the computation keeps its per-tick budget.
// Fallback without humans: the city center.
import { FLOW_FIELD } from '../../data/agents/horde';
import type { SimState } from '../state';

export class ZombieGoals {
  private readonly blockSide: number;
  /** Seed cells of the next job (deduplicated through seedMark). */
  private readonly goalCells: Int32Array;
  private readonly seedMark: Uint8Array;
  /** Per block: 1 while it holds a human seed at the last evaluation. */
  readonly goalFlag: Uint8Array;
  lastStart = 0;
  /** Set when walkability changed: the next evaluation restarts the field even with unchanged goals. */
  forceRestart = false;

  constructor(
    n: number,
    readonly centerCell: number,
  ) {
    this.blockSide = Math.ceil(n / FLOW_FIELD.blockCells);
    this.goalFlag = new Uint8Array(this.blockSide * this.blockSide);
    this.goalCells = new Int32Array(n * n);
    this.seedMark = new Uint8Array(n * n);
  }

  private blockOf(cell: number, n: number): number {
    const bc = FLOW_FIELD.blockCells;
    return Math.floor(Math.floor(cell / n) / bc) * this.blockSide + Math.floor((cell % n) / bc);
  }

  /** Buffers no later read depends on (left out of save games). */
  scratch(): ArrayBufferView[] {
    return [this.goalCells, this.seedMark];
  }

  private seed(cell: number, k: number, walk: Uint8Array): number {
    if (this.seedMark[cell] || !walk[cell]) return k;
    this.seedMark[cell] = 1;
    this.goalCells[k] = cell;
    return k + 1;
  }

  /** Collects the human seed cells; returns their count. */
  private collect(s: SimState): number {
    const n = s.n;
    const walk = s.terrainWalk;
    const c = s.civilians;
    const turn = s.ct.turnTick;
    let k = 0;
    for (let i = 0; i < c.highWater; i++) {
      if (!c.alive[i] || (turn[i] as number) >= 0) continue;
      k = this.seed(c.cell[i] as number, k, walk);
    }
    const p = s.units.pool;
    const garrison = s.units.garrison;
    const B = s.map.buildings;
    for (let u = 0; u < p.highWater; u++) {
      if (!p.alive[u]) continue;
      const b = garrison[u] as number;
      if (b < 0) {
        k = this.seed(p.cell[u] as number, k, walk);
        continue;
      }
      // Garrison: the cells around the building (zombies wear it down from there).
      const x0 = (B.x[b] as number) - 1;
      const y0 = (B.y[b] as number) - 1;
      const x1 = (B.x[b] as number) + (B.w[b] as number);
      const y1 = (B.y[b] as number) + (B.h[b] as number);
      for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) {
        const edge = y === y0 || y === y1;
        for (let x = x0; x <= x1; x += edge ? 1 : x1 - x0) {
          if (x >= 0 && x < n) k = this.seed(y * n + x, k, walk);
        }
      }
    }
    for (let q = 0; q < k; q++) this.seedMark[this.goalCells[q] as number] = 0;
    return k;
  }

  evaluate(s: SimState, tick: number): void {
    const { goalFlag } = this;
    const n = s.n;
    let k = this.collect(s);
    goalFlag.fill(0);
    for (let q = 0; q < k; q++) goalFlag[this.blockOf(this.goalCells[q] as number, n)] = 1;
    let sig = 0x811c9dc5;
    for (let b = 0; b < goalFlag.length; b++) if (goalFlag[b]) sig = Math.imul(sig ^ b, 0x01000193);
    if (k === 0) {
      this.goalCells[k++] = this.centerCell;
      sig = Math.imul(sig ^ this.centerCell, 0x01000193) ^ 0x5a5a5a5a;
    }
    sig >>>= 0;
    const age = tick - this.lastStart;
    const changed = sig !== s.flow.activeSignature && (age >= FLOW_FIELD.goalMinIntervalTicks || tick === 0);
    if (changed || age >= FLOW_FIELD.goalRefreshTicks || this.forceRestart) {
      this.forceRestart = false;
      s.flow.start(this.goalCells, k, sig);
      this.lastStart = tick;
    }
  }
}
