/**
 * Regional reference for the balance report (D44): historical regions (groups of modern countries)
 * and HYDE's population estimate for each at 3000 BCE. Both files are validated on load.
 */
import { readFileSync } from 'node:fs';

export interface Region {
  id: string;
  name: string;
  countries: string[];
}

export interface Reference {
  source: string;
  licence: string;
  year: number;
  /** People per region id, summed from the HYDE grid. */
  people: Record<string, number>;
  /** People in grid cells inside the map's provinces, before coastal snapping. */
  inside: number;
  /** People in coastal cells snapped to a province by a cell corner. */
  snapped: number;
}

function fail(msg: string): never {
  throw new Error(`regional reference: ${msg}`);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

/** Validates the region list: unique ids, each country in exactly one region. */
export function parseRegions(json: unknown): Region[] {
  if (!isRecord(json) || !Array.isArray(json.regions)) fail('regions must be an array');
  const ids = new Set<string>();
  const countries = new Set<string>();
  const out: Region[] = [];
  for (const r of json.regions) {
    if (!isRecord(r) || typeof r.id !== 'string' || typeof r.name !== 'string') {
      fail('each region needs an id and a name');
    }
    if (ids.has(r.id)) fail(`duplicate region "${r.id}"`);
    ids.add(r.id);
    if (!Array.isArray(r.countries) || r.countries.length === 0) fail(`"${r.id}" has no countries`);
    const list: string[] = [];
    for (const c of r.countries) {
      if (typeof c !== 'string') fail(`"${r.id}" has a non-string country`);
      if (countries.has(c)) fail(`country "${c}" is in two regions`);
      countries.add(c);
      list.push(c);
    }
    out.push({ id: r.id, name: r.name, countries: list });
  }
  return out;
}

/** Region index per province, by its modern country; throws if a country has no region. */
export function regionOfProvinces(
  regions: readonly Region[],
  provinces: readonly { country: string }[],
): Int32Array {
  const byCountry = new Map<string, number>();
  regions.forEach((r, i) => {
    for (const c of r.countries) byCountry.set(c, i);
  });
  const out = new Int32Array(provinces.length);
  provinces.forEach((p, id) => {
    const r = byCountry.get(p.country);
    if (r === undefined) fail(`country "${p.country}" (province ${String(id)}) has no region`);
    out[id] = r;
  });
  return out;
}

/** Validates the reference against the region list: one non-negative count per region. */
export function parseReference(json: unknown, regions: readonly Region[]): Reference {
  if (!isRecord(json)) fail('reference must be an object');
  const { source, licence, year, people, inside, snapped } = json;
  if (typeof source !== 'string' || typeof licence !== 'string') fail('source and licence needed');
  if (typeof year !== 'number' || !Number.isInteger(year)) fail('year must be an integer');
  if (!isCount(inside) || !isCount(snapped)) fail('inside and snapped must be counts');
  if (!isRecord(people)) fail('people must be an object');
  const out: Record<string, number> = {};
  for (const r of regions) {
    const n = people[r.id];
    if (!isCount(n)) fail(`no count for region "${r.id}"`);
    out[r.id] = n;
  }
  for (const k of Object.keys(people)) {
    if (!(k in out)) fail(`unknown region "${k}"`);
  }
  return { source, licence, year, people: out, inside, snapped };
}

export const REGIONS_PATH = 'bench/data/regions.json';
/** Written by `npm run reference:build` from the HYDE grid (not shipped with the app). */
export const REFERENCE_PATH = 'bench/data/reference-3000bce.json';

export function loadRegions(): Region[] {
  return parseRegions(JSON.parse(readFileSync(REGIONS_PATH, 'utf8')));
}

export function loadReference(regions: readonly Region[] = loadRegions()): Reference {
  return parseReference(JSON.parse(readFileSync(REFERENCE_PATH, 'utf8')), regions);
}
