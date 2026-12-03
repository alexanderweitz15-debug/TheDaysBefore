// Reachability (decision 2026-12-03): 4-connected components of the terrain grid. Walls, gates and barricades
// count as breakable, so only water and buildings separate components. The terrain never changes, so the labels
// are computed once; tests that carve terrain call rebuild(). The zombie flow field uses the same passability
// (diagonals need both orthogonal neighbors), so "same component" equals "the hunting field reaches".
import { floodFill } from '../map/grid';

export class Reach {
  /** Component per map cell, -1 for water and buildings. */
  readonly label: Int32Array;
  count = 0;
  /** Per component scratch bits (stranded check). Sized for the worst case, never reallocated. */
  readonly mark: Uint8Array;

  constructor(
    readonly n: number,
    private readonly walk: Uint8Array,
  ) {
    this.label = new Int32Array(n * n);
    this.mark = new Uint8Array(n * n);
    this.rebuild();
  }

  rebuild(): void {
    const { n, walk, label } = this;
    label.fill(-1);
    const queue = new Int32Array(n * n);
    const pass = (i: number): boolean => walk[i] === 1;
    let k = 0;
    for (let c = 0; c < label.length; c++)
      if (label[c] === -1 && walk[c] === 1) floodFill(n, c, pass, label, k++, queue);
    this.count = k;
  }

  /** Derived buffers (left out of save games; the map rebuilds them). */
  scratch(): ArrayBufferView[] {
    return [this.label, this.mark];
  }
}
