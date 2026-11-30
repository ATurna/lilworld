import { describe, expect, test } from 'vitest';
import {
  areaBelowKm2,
  findCut,
  isDesert,
  planMerges,
  polygonsAreaKm2,
  ringAreaKm2,
  splitCount,
  type MergeRegion,
} from '../../scripts/map/rebalance';

/** 1°×1° square ring at the equator, closed GeoJSON style. */
const square = (x: number, y: number, size = 1): number[][] => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];

describe('area', () => {
  test('1°×1° at the equator is about 12,300 km²', () => {
    expect(ringAreaKm2(square(0, 0))).toBeGreaterThan(12_200);
    expect(ringAreaKm2(square(0, 0))).toBeLessThan(12_400);
  });

  test('holes are subtracted', () => {
    const outer = square(0, 0, 2);
    const hole = square(0.5, 0.5, 1);
    expect(polygonsAreaKm2([[outer, hole]])).toBeCloseTo(ringAreaKm2(outer) - ringAreaKm2(hole), 3);
  });

  test('findCut splits area by the requested fraction, even for concave shapes', () => {
    // L-shape: concave polygon.
    const l = [
      [0, 0],
      [3, 0],
      [3, 1],
      [1, 1],
      [1, 3],
      [0, 3],
      [0, 0],
    ];
    const polys = [[l]];
    const cut = findCut(polys, 0, 0, 3, 0.5);
    expect(areaBelowKm2(polys, 0, cut) / polygonsAreaKm2(polys)).toBeCloseTo(0.5, 3);
  });
});

describe('split rules', () => {
  test('normal regions split above 60k km² into ~30k pieces', () => {
    expect(splitCount(59_000, false)).toBe(1);
    expect(splitCount(61_000, false)).toBe(2);
    expect(splitCount(150_000, false)).toBe(5);
  });

  test('deserts may stay larger', () => {
    expect(splitCount(150_000, true)).toBe(1);
    expect(splitCount(600_000, true)).toBe(5);
  });

  test('desert zones', () => {
    expect(isDesert(10, 25)).toBe(true); // central Sahara
    expect(isDesert(29.9, 31.2)).toBe(false); // Alexandria
    expect(isDesert(12.5, 41.9)).toBe(false); // Rome
  });
});

describe('planMerges', () => {
  const region = (
    areaKm2: number,
    country: string,
    code: string,
    neighbours: number[],
    nearby: number[] = [],
  ): MergeRegion => ({ areaKm2, country, code, neighbours, nearby });

  test('merges small regions into the smallest same-country neighbour', () => {
    // 0 (5k) touches 1 (30k) and 2 (10k); all same country → 0 joins 2, then 2+0 (15k) joins 1.
    const groups = planMerges([
      region(5_000, 'A', 'a', [1, 2]),
      region(30_000, 'A', 'b', [0, 2]),
      region(10_000, 'A', 'c', [0, 1]),
    ]);
    expect(new Set(groups).size).toBe(1);
  });

  test('never merges across countries', () => {
    const groups = planMerges([region(5_000, 'A', 'a', [1]), region(5_000, 'B', 'b', [0])]);
    expect(groups[0]).not.toBe(groups[1]);
  });

  test('islands fall back to nearby same-country regions', () => {
    const groups = planMerges([
      region(500, 'A', 'island', [], [1]),
      region(25_000, 'A', 'main', []),
    ]);
    expect(groups[0]).toBe(groups[1]);
  });

  test('only tiny islands cross the sea; bigger ones like Crete stay separate', () => {
    const groups = planMerges([
      region(8_000, 'A', 'crete', [], [1]),
      region(25_000, 'A', 'main', []),
    ]);
    expect(groups[0]).not.toBe(groups[1]);
  });

  test('large regions are left alone', () => {
    const groups = planMerges([region(25_000, 'A', 'a', [1]), region(25_000, 'A', 'b', [0])]);
    expect(groups[0]).not.toBe(groups[1]);
  });

  test('is deterministic', () => {
    const input = [
      region(1_000, 'A', 'x', [1, 2]),
      region(1_000, 'A', 'y', [0, 2]),
      region(1_000, 'A', 'z', [0, 1]),
    ];
    expect(planMerges(input)).toEqual(planMerges(input));
  });
});
