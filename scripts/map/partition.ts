/**
 * Barrier-aware region partition on a grid (D7). Pure; no I/O.
 *
 * Pieces grow from seeds by cheapest travel cost. Mountains and rivers are expensive to cross, so
 * piece borders settle on ridges and rivers. Cradle-river valleys are cheap to travel along, so
 * pieces string along the river and borders cross it. Deterministic value noise makes borders
 * wobble where there is no barrier. Additive seed weights balance piece areas.
 */

/** Cost multipliers per km travelled through a cell. */
export const COST = {
  mountain: 4, // wide band: borders fall inside it, near the ridge
  river: 30, // one-cell line: expensive to cross
  cradleRiver: 0.25, // cheap along the valley
  outside: 25, // grid cells outside the region (still labelled, then clipped away)
  noise: 0.6, // ± amplitude of the wobble multiplier
} as const;
/** Wobble wavelength, km. */
export const NOISE_WAVELENGTH_KM = 90;

/** Grid cell kinds. */
export const Cell = { Land: 0, Mountain: 1, River: 2, CradleRiver: 3 } as const;

export interface Grid {
  cols: number;
  rows: number;
  /** Cell centre → km coordinates (equirectangular at the grid's mid-latitude). */
  xKm: Float64Array;
  yKm: Float64Array;
  /** 1 if the cell centre is inside the region. */
  inside: Uint8Array;
  /** Cell kind (a `Cell` value). */
  kind: Uint8Array;
  /** Area of one cell, km². */
  cellAreaKm2: number;
}

/** Deterministic 2D value noise in [-1, 1] (smooth, seeded integer hash). */
export function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return ((h >>> 0) / 4294967295) * 2 - 1;
}

/** Per-cell travel cost multiplier. `noiseXKm/noiseYKm` are global km coords for stable noise. */
export function cellCosts(
  grid: Grid,
  noiseXKm: Float64Array,
  noiseYKm: Float64Array,
  seed: number,
): Float64Array {
  const n = grid.cols * grid.rows;
  const cost = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const wobble =
      1 +
      COST.noise *
        valueNoise(
          (noiseXKm[i] ?? 0) / NOISE_WAVELENGTH_KM,
          (noiseYKm[i] ?? 0) / NOISE_WAVELENGTH_KM,
          seed,
        );
    let m = wobble;
    const kind = grid.kind[i];
    if (kind === Cell.Mountain) m *= COST.mountain;
    else if (kind === Cell.River) m *= COST.river;
    else if (kind === Cell.CradleRiver) m *= COST.cradleRiver;
    if (grid.inside[i] !== 1) m *= COST.outside;
    cost[i] = m;
  }
  return cost;
}

/** Binary min-heap of (key, index) with deterministic tie-break on index. */
class Heap {
  private keys: number[] = [];
  private idx: number[] = [];
  get size(): number {
    return this.keys.length;
  }
  push(key: number, i: number): void {
    this.keys.push(key);
    this.idx.push(i);
    let c = this.keys.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (!this.less(c, p)) break;
      this.swap(c, p);
      c = p;
    }
  }
  pop(): [number, number] {
    const key = this.keys[0] ?? 0;
    const i = this.idx[0] ?? 0;
    const lastKey = this.keys.pop() ?? 0;
    const lastIdx = this.idx.pop() ?? 0;
    if (this.keys.length > 0) {
      this.keys[0] = lastKey;
      this.idx[0] = lastIdx;
      let p = 0;
      for (;;) {
        const l = 2 * p + 1;
        const r = l + 1;
        let m = p;
        if (l < this.keys.length && this.less(l, m)) m = l;
        if (r < this.keys.length && this.less(r, m)) m = r;
        if (m === p) break;
        this.swap(m, p);
        p = m;
      }
    }
    return [key, i];
  }
  private less(a: number, b: number): boolean {
    const ka = this.keys[a] ?? 0;
    const kb = this.keys[b] ?? 0;
    return ka < kb || (ka === kb && (this.idx[a] ?? 0) < (this.idx[b] ?? 0));
  }
  private swap(a: number, b: number): void {
    const k = this.keys[a] ?? 0;
    this.keys[a] = this.keys[b] ?? 0;
    this.keys[b] = k;
    const i = this.idx[a] ?? 0;
    this.idx[a] = this.idx[b] ?? 0;
    this.idx[b] = i;
  }
}

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/** Cheapest travel cost from `source` to every cell (8-neighbour Dijkstra). */
export function travelCost(grid: Grid, cost: Float64Array, source: number): Float64Array {
  const n = grid.cols * grid.rows;
  const dist = new Float64Array(n).fill(Infinity);
  dist[source] = 0;
  const heap = new Heap();
  heap.push(0, source);
  while (heap.size > 0) {
    const [d, i] = heap.pop();
    if (d > (dist[i] ?? Infinity)) continue;
    const cx = i % grid.cols;
    const cy = (i - cx) / grid.cols;
    for (const [dx, dy] of NEIGHBOURS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= grid.cols || ny >= grid.rows) continue;
      const j = ny * grid.cols + nx;
      const step = Math.hypot(
        (grid.xKm[j] ?? 0) - (grid.xKm[i] ?? 0),
        (grid.yKm[j] ?? 0) - (grid.yKm[i] ?? 0),
      );
      const nd = d + (step * ((cost[i] ?? 1) + (cost[j] ?? 1))) / 2;
      if (nd < (dist[j] ?? Infinity)) {
        dist[j] = nd;
        heap.push(nd, j);
      }
    }
  }
  return dist;
}

/** k seed cells inside the region: farthest-point start, then k-means (Lloyd) in km space. */
export function chooseSeeds(grid: Grid, k: number): number[] {
  const insideCells: number[] = [];
  for (let i = 0; i < grid.inside.length; i++) if (grid.inside[i] === 1) insideCells.push(i);
  if (insideCells.length === 0) return [];
  let cx = 0;
  let cy = 0;
  for (const i of insideCells) {
    cx += grid.xKm[i] ?? 0;
    cy += grid.yKm[i] ?? 0;
  }
  cx /= insideCells.length;
  cy /= insideCells.length;
  const centres: [number, number][] = [];
  // Farthest-point initialisation from the centroid.
  let px = cx;
  let py = cy;
  const minD = new Float64Array(insideCells.length).fill(Infinity);
  for (let s = 0; s < k; s++) {
    let best = 0;
    let bestD = -1;
    insideCells.forEach((c, t) => {
      const dd = ((grid.xKm[c] ?? 0) - px) ** 2 + ((grid.yKm[c] ?? 0) - py) ** 2;
      if (dd < (minD[t] ?? Infinity)) minD[t] = dd;
      if ((minD[t] ?? 0) > bestD) {
        bestD = minD[t] ?? 0;
        best = c;
      }
    });
    px = grid.xKm[best] ?? 0;
    py = grid.yKm[best] ?? 0;
    centres.push([px, py]);
  }
  // Lloyd iterations.
  for (let iter = 0; iter < 15; iter++) {
    const sx = new Float64Array(k);
    const sy = new Float64Array(k);
    const cnt = new Float64Array(k);
    for (const c of insideCells) {
      const x = grid.xKm[c] ?? 0;
      const y = grid.yKm[c] ?? 0;
      let best = 0;
      let bestD = Infinity;
      centres.forEach(([ux, uy], s) => {
        const d = (x - ux) ** 2 + (y - uy) ** 2;
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      });
      sx[best] = (sx[best] ?? 0) + x;
      sy[best] = (sy[best] ?? 0) + y;
      cnt[best] = (cnt[best] ?? 0) + 1;
    }
    for (let s = 0; s < k; s++) {
      if ((cnt[s] ?? 0) > 0)
        centres[s] = [(sx[s] ?? 0) / (cnt[s] ?? 1), (sy[s] ?? 0) / (cnt[s] ?? 1)];
    }
  }
  // Snap each centre to the nearest inside cell.
  return centres.map(([ux, uy]) => {
    let best = insideCells[0] ?? 0;
    let bestD = Infinity;
    for (const c of insideCells) {
      const d = ((grid.xKm[c] ?? 0) - ux) ** 2 + ((grid.yKm[c] ?? 0) - uy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  });
}

/**
 * Labels every grid cell with a piece 0..k-1. Areas (inside cells only) are balanced by adjusting
 * additive seed weights; then disconnected fragments are absorbed by their main neighbour.
 */
export function partition(grid: Grid, cost: Float64Array, k: number): Int32Array {
  const n = grid.cols * grid.rows;
  const labels = new Int32Array(n);
  const seeds = chooseSeeds(grid, k);
  if (seeds.length < 2) return labels;
  const dists = seeds.map((s) => travelCost(grid, cost, s));
  const weights = new Float64Array(seeds.length);
  let insideCount = 0;
  for (let i = 0; i < n; i++) insideCount += grid.inside[i] === 1 ? 1 : 0;
  const target = insideCount / seeds.length;
  // Typical travel cost across one piece: sets the weight step size.
  const scale = Math.sqrt(target * grid.cellAreaKm2) * 2;

  const assign = (): Float64Array => {
    const counts = new Float64Array(seeds.length);
    for (let i = 0; i < n; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let s = 0; s < seeds.length; s++) {
        const d = (dists[s]?.[i] ?? Infinity) + (weights[s] ?? 0);
        if (d < bestD) {
          bestD = d;
          best = s;
        }
      }
      labels[i] = best;
      if (grid.inside[i] === 1) counts[best] = (counts[best] ?? 0) + 1;
    }
    return counts;
  };

  for (let iter = 0; iter < 80; iter++) {
    const counts = assign();
    const rate = 0.5 * (1 - iter / 80);
    for (let s = 0; s < seeds.length; s++) {
      weights[s] = (weights[s] ?? 0) + rate * scale * ((counts[s] ?? 0) / target - 1);
    }
  }
  assign();
  absorbFragments(grid, labels);
  return labels;
}

/**
 * Keeps each label's largest 4-connected component of inside cells; other inside fragments join the
 * label they border most. Outside cells are ignored (they are clipped away later).
 */
export function absorbFragments(grid: Grid, labels: Int32Array): void {
  const n = grid.cols * grid.rows;
  const comp = new Int32Array(n).fill(-1);
  const compLabel: number[] = [];
  const compCells: number[][] = [];
  const around = (i: number): number[] => {
    const x = i % grid.cols;
    const y = (i - x) / grid.cols;
    return [
      x > 0 ? i - 1 : -1,
      x < grid.cols - 1 ? i + 1 : -1,
      y > 0 ? i - grid.cols : -1,
      y < grid.rows - 1 ? i + grid.cols : -1,
    ];
  };
  for (let start = 0; start < n; start++) {
    if (comp[start] !== -1 || grid.inside[start] !== 1) continue;
    const id = compLabel.length;
    const label = labels[start] ?? 0;
    const cells: number[] = [];
    comp[start] = id;
    const stack = [start];
    while (stack.length > 0) {
      const i = stack.pop() ?? 0;
      cells.push(i);
      for (const j of around(i)) {
        if (j >= 0 && comp[j] === -1 && grid.inside[j] === 1 && labels[j] === label) {
          comp[j] = id;
          stack.push(j);
        }
      }
    }
    compLabel.push(label);
    compCells.push(cells);
  }
  const main = new Map<number, number>();
  compLabel.forEach((label, id) => {
    const cur = main.get(label);
    if (cur === undefined || (compCells[id]?.length ?? 0) > (compCells[cur]?.length ?? 0)) {
      main.set(label, id);
    }
  });
  for (let id = 0; id < compLabel.length; id++) {
    if (main.get(compLabel[id] ?? 0) === id) continue;
    const votes = new Map<number, number>();
    for (const i of compCells[id] ?? []) {
      for (const j of around(i)) {
        if (j >= 0 && comp[j] !== id && grid.inside[j] === 1) {
          const l = labels[j] ?? 0;
          votes.set(l, (votes.get(l) ?? 0) + 1);
        }
      }
    }
    let best = compLabel[id] ?? 0;
    let bestVotes = 0;
    for (const [label, v] of [...votes.entries()].sort((a, b) => a[0] - b[0])) {
      if (v > bestVotes) {
        bestVotes = v;
        best = label;
      }
    }
    // Islands with no inside neighbours keep their label.
    for (const i of compCells[id] ?? []) labels[i] = best;
  }
}
