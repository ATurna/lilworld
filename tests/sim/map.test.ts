import { describe, expect, test } from 'vitest';
import { hashMap, parseMap } from '../../src/sim/map';

const province = (id: number, neighbours: number[], seaNeighbours: number[] = []) => ({
  id,
  name: `P${String(id)}`,
  country: 'A',
  areaKm2: 30_000,
  neighbours,
  seaNeighbours,
  polygons: [],
});
const valid = () => ({
  provinces: [province(0, [1]), province(1, [0], [2]), province(2, [], [1])],
});

describe('parseMap', () => {
  test('keeps the sim fields and drops geometry', () => {
    const map = parseMap(valid());
    expect(map.provinces.length).toBe(3);
    expect(map.provinces[1]).toEqual({
      id: 1,
      name: 'P1',
      country: 'A',
      areaKm2: 30_000,
      neighbours: [0],
      seaNeighbours: [2],
    });
  });

  test.each([
    ['missing provinces', {}],
    ['non-sequential ids', { provinces: [province(1, [])] }],
    ['out-of-range neighbour', { provinces: [province(0, [5])] }],
    ['self link', { provinces: [province(0, [0])] }],
    ['asymmetric land link', { provinces: [province(0, [1]), province(1, [])] }],
    ['asymmetric sea link', { provinces: [province(0, [], [1]), province(1, [])] }],
    ['bad area', { provinces: [{ ...province(0, []), areaKm2: 0 }] }],
  ])('rejects %s', (_name, json) => {
    expect(() => parseMap(json)).toThrow();
  });

  test('hashMap is stable and sensitive to adjacency', () => {
    expect(hashMap(parseMap(valid()))).toBe(hashMap(parseMap(valid())));
    const changed = valid();
    changed.provinces[1] = province(1, [0]);
    changed.provinces[2] = province(2, []);
    expect(hashMap(parseMap(changed))).not.toBe(hashMap(parseMap(valid())));
  });
});
