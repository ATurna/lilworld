import { describe, expect, test } from 'vitest';
import { Cell, cellCosts, partition, valueNoise, type Grid } from '../../scripts/map/partition';

/** Square grid of `size`×`size` cells, 1 km apart, all inside; optional per-cell kinds. */
function makeGrid(size: number, kindAt: (x: number, y: number) => number = () => Cell.Land): Grid {
  const n = size * size;
  const grid: Grid = {
    cols: size,
    rows: size,
    xKm: new Float64Array(n),
    yKm: new Float64Array(n),
    inside: new Uint8Array(n).fill(1),
    kind: new Uint8Array(n),
    cellAreaKm2: 1,
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      grid.xKm[i] = x;
      grid.yKm[i] = y;
      grid.kind[i] = kindAt(x, y);
    }
  }
  return grid;
}

function split(grid: Grid, k: number): Int32Array {
  const costs = cellCosts(grid, grid.xKm, grid.yKm, 7);
  return partition(grid, costs, k);
}

function counts(labels: Int32Array, k: number): number[] {
  const c = new Array<number>(k).fill(0);
  for (const l of labels) c[l] = (c[l] ?? 0) + 1;
  return c;
}

describe('valueNoise', () => {
  test('is deterministic and bounded', () => {
    for (let i = 0; i < 50; i++) {
      const v = valueNoise(i * 0.37, i * 0.91, 42);
      expect(v).toBe(valueNoise(i * 0.37, i * 0.91, 42));
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
    }
  });
});

describe('partition', () => {
  test('pieces have roughly equal area', () => {
    const k = 4;
    const c = counts(split(makeGrid(60), k), k);
    const target = (60 * 60) / k;
    for (const n of c) expect(Math.abs(n / target - 1)).toBeLessThan(0.25);
  });

  test('is deterministic', () => {
    expect(split(makeGrid(40), 3)).toEqual(split(makeGrid(40), 3));
  });

  test('a mountain ridge becomes the border', () => {
    // Vertical mountain band in the middle: the two halves should not mix across it.
    const grid = makeGrid(60, (x) => (x >= 28 && x <= 31 ? Cell.Mountain : Cell.Land));
    const labels = split(grid, 2);
    const left = labels[30 * 60 + 5];
    const right = labels[30 * 60 + 55];
    expect(left).not.toBe(right);
    let crossings = 0;
    for (let y = 0; y < 60; y++) {
      for (let x = 0; x < 26; x++) if (labels[y * 60 + x] !== left) crossings++;
      for (let x = 34; x < 60; x++) if (labels[y * 60 + x] !== right) crossings++;
    }
    expect(crossings).toBe(0);
  });

  test('a cradle river is split across, not along', () => {
    // Long horizontal river through the middle of a wide strip: pieces should each contain river.
    const w = 120;
    const h = 30;
    const grid = makeGrid(w, (_, y) => (y === 15 ? Cell.CradleRiver : Cell.Land));
    // Only the strip y < h is inside.
    for (let i = 0; i < w * w; i++) grid.inside[i] = (grid.yKm[i] ?? 0) < h ? 1 : 0;
    const labels = split(grid, 3);
    const onRiver = new Set<number>();
    for (let x = 0; x < w; x++) onRiver.add(labels[15 * w + x] ?? -1);
    expect(onRiver.size).toBe(3);
  });

  test('every piece is one connected area', () => {
    const size = 50;
    const labels = split(makeGrid(size), 5);
    const seen = new Set<number>();
    for (let l = 0; l < 5; l++) {
      const start = labels.indexOf(l);
      if (start < 0) continue;
      const stack = [start];
      const visited = new Set([start]);
      while (stack.length > 0) {
        const i = stack.pop() ?? 0;
        const x = i % size;
        for (const j of [i - 1, i + 1, i - size, i + size]) {
          if (j < 0 || j >= size * size || visited.has(j) || labels[j] !== l) continue;
          if (Math.abs((j % size) - x) > 1) continue;
          visited.add(j);
          stack.push(j);
        }
      }
      expect(visited.size).toBe(labels.filter((v) => v === l).length);
      seen.add(l);
    }
    expect(seen.size).toBe(5);
  });
});
