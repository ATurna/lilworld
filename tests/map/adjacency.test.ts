import { describe, expect, test } from 'vitest';
import {
  findStraits,
  parseSeaRoutes,
  resolveRoutes,
  type AdjacencyProvince,
  type PickFn,
} from '../../scripts/map/adjacency';

/** Axis-aligned box province as flat [lon, lat] ring. */
const box = (x0: number, y0: number, x1: number, y1: number): AdjacencyProvince => ({
  polygons: [[[x0, y0, x1, y0, x1, y1, x0, y1]]],
});

/** Picks by box containment; anything else is `outside` (-1 sea, -2 off-map land). */
const picker =
  (provinces: AdjacencyProvince[], outside = -1): PickFn =>
  (lon, lat) => {
    for (let id = 0; id < provinces.length; id++) {
      const r = provinces[id]?.polygons[0]?.[0] ?? [];
      if (lon >= (r[0] ?? 0) && lon <= (r[2] ?? 0) && lat >= (r[1] ?? 0) && lat <= (r[5] ?? 0)) {
        return id;
      }
    }
    return outside;
  };

describe('findStraits', () => {
  // At 40°N, 0.2° of longitude ≈ 17 km, 1° ≈ 85 km.
  test('links coasts across a narrow sea gap', () => {
    const ps = [box(0, 40, 1, 41), box(1.2, 40, 2, 41)];
    expect(findStraits(ps, [[], []], picker(ps)).sea).toEqual([[0, 1]]);
  });

  test('ignores gaps wider than 50 km', () => {
    const ps = [box(0, 40, 1, 41), box(2, 40, 3, 41)];
    expect(findStraits(ps, [[], []], picker(ps)).sea).toEqual([]);
  });

  test('never links across a third province', () => {
    const ps = [box(0, 40, 1, 41), box(1.25, 40, 2, 41), box(1.05, 39, 1.2, 42)];
    const { sea } = findStraits(ps, [[], [], []], picker(ps));
    expect(sea).not.toContainEqual([0, 1]);
  });

  test('never links across land outside the map', () => {
    const ps = [box(0, 40, 1, 41), box(1.2, 40, 2, 41)];
    expect(findStraits(ps, [[], []], picker(ps, -2)).sea).toEqual([]);
  });

  test('skips pairs that already share a land border', () => {
    const ps = [box(0, 40, 1, 41), box(1.2, 40, 2, 41)];
    expect(findStraits(ps, [[1], [0]], picker(ps)).sea).toEqual([]);
  });
});

describe('sea routes', () => {
  const ps = [box(0, 0, 1, 1), box(5, 0, 6, 1)];
  const pick = picker(ps);

  test('resolve to province pairs', () => {
    expect(resolveRoutes([{ name: 'r', from: [0.5, 0.5], to: [5.5, 0.5] }], pick)).toEqual([
      [0, 1],
    ]);
  });

  test('reject endpoints at sea or in the same province', () => {
    expect(() => resolveRoutes([{ name: 'wet', from: [3, 0.5], to: [5.5, 0.5] }], pick)).toThrow(
      /wet/,
    );
    expect(() => resolveRoutes([{ name: 'same', from: [0.2, 0.2], to: [0.8, 0.8] }], pick)).toThrow(
      /same province/,
    );
  });

  test('validate the JSON shape', () => {
    expect(() => parseSeaRoutes({})).toThrow();
    expect(() => parseSeaRoutes({ routes: [{ name: 'x', from: [0], to: [1, 2] }] })).toThrow();
    expect(parseSeaRoutes({ routes: [{ name: 'x', from: [0, 1], to: [1, 2] }] })).toHaveLength(1);
  });
});
