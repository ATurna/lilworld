import { describe, expect, test } from 'vitest';
import { hashMap, parseMap } from '../../src/sim/map';

const province = (id: number, neighbours: number[], seaNeighbours: number[] = []) => ({
  id,
  name: `P${String(id)}`,
  country: 'A',
  areaKm2: 30_000,
  lon: 0,
  lat: 0,
  desert: 0.25,
  mountain: 0,
  steppe: 0,
  riverKm: 120,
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
      lon: 0,
      lat: 0,
      desert: 0.25,
      mountain: 0,
      steppe: 0,
      riverKm: 120,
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
    ['desert share above 1', { provinces: [{ ...province(0, []), desert: 1.2 }] }],
    ['missing mountain share', { provinces: [{ ...province(0, []), mountain: undefined }] }],
    ['negative riverKm', { provinces: [{ ...province(0, []), riverKm: -1 }] }],
  ])('rejects %s', (_name, json) => {
    expect(() => parseMap(json)).toThrow();
  });

  test('hashMap is stable and sensitive to adjacency', () => {
    expect(hashMap(parseMap(valid()))).toBe(hashMap(parseMap(valid())));
    const changed = valid();
    changed.provinces[1] = province(1, [0]);
    changed.provinces[2] = province(2, []);
    expect(hashMap(parseMap(changed))).not.toBe(hashMap(parseMap(valid())));
    const drier = valid();
    drier.provinces[0] = { ...province(0, [1]), desert: 0.5 };
    expect(hashMap(parseMap(drier))).not.toBe(hashMap(parseMap(valid())));
  });
});
