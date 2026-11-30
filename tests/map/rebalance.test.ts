import { describe, expect, test } from 'vitest';
import {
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

  test('non-tiny regions never merge across countries', () => {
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

  test('tiny regions with no same-country option merge across countries', () => {
    // Microstate (500 km², country B) touching a 25k region of country A.
    const groups = planMerges([region(500, 'B', 'micro', [1]), region(25_000, 'A', 'big', [0])]);
    expect(groups[0]).toBe(groups[1]);
  });

  test('tiny enclaves join the land around them, not their country across the sea', () => {
    const groups = planMerges([
      region(500, 'A', 'enclave', [1], [2]), // touches B by land, near A across the sea (Ceuta)
      region(10_000, 'B', 'b', [0]),
      region(30_000, 'A', 'a', []),
    ]);
    expect(groups[0]).toBe(groups[1]);
  });

  test('a same-country land neighbour beats everything', () => {
    const groups = planMerges([
      region(500, 'A', 'tiny', [1, 2]),
      region(10_000, 'B', 'b', [0]),
      region(30_000, 'A', 'a', [0]),
    ]);
    expect(groups[0]).toBe(groups[2]);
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
