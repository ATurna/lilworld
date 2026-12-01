import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseMap } from '../../src/sim/map';
import {
  loadRegions,
  parseReference,
  parseRegions,
  regionOfProvinces,
  type Region,
} from '../../bench/reference';

const region = (id: string, countries: string[]): Region => ({ id, name: id, countries });

describe('regions', () => {
  test('every province on the real map falls in exactly one region', () => {
    const map = parseMap(JSON.parse(readFileSync('public/map/provinces.json', 'utf8')));
    const regions = loadRegions();
    const regionOf = regionOfProvinces(regions, map.provinces);
    const used = new Set(regionOf);
    expect(used.size).toBe(regions.length); // no empty region
  });

  test('rejects a country in two regions, duplicate ids and empty regions', () => {
    const json = (regions: unknown[]): unknown => ({ regions });
    expect(() => parseRegions(json([region('a', ['X']), region('b', ['X'])]))).toThrow(
      /two regions/,
    );
    expect(() => parseRegions(json([region('a', ['X']), region('a', ['Y'])]))).toThrow(/duplicate/);
    expect(() => parseRegions(json([region('a', [])]))).toThrow(/no countries/);
  });

  test('rejects a province whose country has no region', () => {
    expect(() => regionOfProvinces([region('a', ['X'])], [{ country: 'Y' }])).toThrow(/"Y"/);
  });
});

describe('parseReference', () => {
  const regions = [region('a', ['X']), region('b', ['Y'])];
  const ok = {
    source: 'test',
    licence: 'CC BY 4.0',
    year: -3000,
    people: { a: 10, b: 0 },
    inside: 9,
    snapped: 1,
  };

  test('accepts one count per region', () => {
    expect(parseReference(ok, regions).people).toEqual({ a: 10, b: 0 });
  });

  test('rejects missing, unknown or negative counts', () => {
    expect(() => parseReference({ ...ok, people: { a: 1 } }, regions)).toThrow(/"b"/);
    expect(() => parseReference({ ...ok, people: { a: 1, b: 1, c: 1 } }, regions)).toThrow(/"c"/);
    expect(() => parseReference({ ...ok, people: { a: -1, b: 1 } }, regions)).toThrow(/"a"/);
  });
});
