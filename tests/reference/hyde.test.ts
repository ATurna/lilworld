import { describe, expect, test } from 'vitest';
import { buildPickIndex, pick } from '../../src/render/picking';
import type { ProvinceAsset } from '../../src/render/map';
import { parseAsc, sumByRegion } from '../../scripts/reference/hyde';

const asc = (header: string, rows: string[]): string => `${header}\n${rows.join('\n')}\n`;
const HEADER = 'ncols 4\nnrows 2\nxllcorner 0\nyllcorner 0\ncellsize 1\nNODATA_value -9999';

/** Axis-aligned box province in lon/lat. */
const box = (id: number, x0: number, y0: number, x1: number, y1: number): ProvinceAsset => ({
  id,
  name: `p${String(id)}`,
  country: 'X',
  areaKm2: 1,
  polygons: [[[x0, y0, x1, y0, x1, y1, x0, y1]]],
});

describe('parseAsc', () => {
  test('reads header and values, top row first, NODATA as 0', () => {
    const g = parseAsc(asc(HEADER, ['1 2 3 4', '5 -9999 7 8.5']));
    expect([g.cols, g.rows, g.xll, g.yll, g.cellDeg]).toEqual([4, 2, 0, 0, 1]);
    expect(Array.from(g.values)).toEqual([1, 2, 3, 4, 5, 0, 7, 8.5]);
  });

  test('rejects a short or long grid', () => {
    expect(() => parseAsc(asc(HEADER, ['1 2 3 4', '5 6 7']))).toThrow(/7 values/);
    expect(() => parseAsc(asc(HEADER, ['1 2 3 4', '5 6 7 8 9']))).toThrow(/more values/);
  });

  test('rejects a missing header key', () => {
    expect(() =>
      parseAsc('ncols 1\nnrows 1\nxllcorner 0\nyllcorner 0\ncellsize 1\nfoo 1\n0\n'),
    ).toThrow(/nodata_value/);
  });
});

describe('sumByRegion', () => {
  // Grid cells: columns 0–3 (lon 0–4), rows top (lat 1–2) and bottom (lat 0–1).
  const grid = parseAsc(asc(HEADER, ['1 2 3 4', '10 20 30 40']));

  test('sums cells by the region of the province under their centre', () => {
    // Boxes stop short of cell edges so no tested point lies on a border; column 3 is off-map.
    const provinces = [box(0, 0, 0, 1.9, 2), box(1, 2.1, 0, 2.9, 2)];
    const index = buildPickIndex(provinces);
    const at = (lon: number, lat: number): number => pick(index, lon, lat);
    const t = sumByRegion(grid, at, Int32Array.from([0, 1]), 2);
    expect(Array.from(t.people)).toEqual([33, 33]);
    expect(t.inside).toBe(66);
    expect(t.snapped).toBe(0);
  });

  test('snaps a coastal cell whose centre misses but a corner hits', () => {
    // Province 1 is a sliver around (4, 0): only the bottom-right cell reaches it, by a corner.
    // Column 2 touches neither province and is dropped.
    const provinces = [box(0, 0, 0, 1.9, 2), box(1, 3.95, -0.05, 4.05, 0.05)];
    const index = buildPickIndex(provinces);
    const at = (lon: number, lat: number): number => pick(index, lon, lat);
    const t = sumByRegion(grid, at, Int32Array.from([0, 0]), 1);
    expect(t.inside).toBe(33);
    expect(t.snapped).toBe(40);
    expect(Array.from(t.people)).toEqual([73]);
  });
});
