/**
 * Builds bench/data/reference-3000bce.json from HYDE 3.2.1 (CC BY 3.0, D44).
 * Run: npm run reference:build -- <path to popc_3000BC.asc>. The grid itself is never committed.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { loadRegions, regionOfProvinces, REFERENCE_PATH } from '../../bench/reference.ts';
import type { MapAsset } from '../../src/render/map.ts';
import { buildPickIndex, pick } from '../../src/render/picking.ts';
import { parseAsc, sumByRegion } from './hyde.ts';

const ascPath = process.argv[2];
if (ascPath === undefined) {
  console.error('usage: npm run reference:build -- <popc_3000BC.asc>');
  process.exit(1);
}

const map = JSON.parse(readFileSync('public/map/provinces.json', 'utf8')) as MapAsset;
const regions = loadRegions();
const regionOf = regionOfProvinces(regions, map.provinces);
const index = buildPickIndex(map.provinces);
const grid = parseAsc(readFileSync(ascPath, 'utf8'));
const totals = sumByRegion(grid, (lon, lat) => pick(index, lon, lat), regionOf, regions.length);

const people: Record<string, number> = {};
regions.forEach((r, i) => {
  people[r.id] = Math.round(totals.people[i] ?? 0);
});
const reference = {
  source:
    'HYDE 3.2.1 baseline, popc_3000BC (Klein Goldewijk, Beusen, Doelman and Stehfest 2017, ESSD 9, 927–953, doi:10.17026/dans-25g-gez3), summed over the map provinces by region',
  licence: 'CC BY 3.0',
  year: -3000,
  people,
  inside: Math.round(totals.inside),
  snapped: Math.round(totals.snapped),
};
writeFileSync(REFERENCE_PATH, `${JSON.stringify(reference, null, 2)}\n`);

const total = totals.inside + totals.snapped;
console.log(
  `map total ${(total / 1e6).toFixed(2)}M (${((100 * totals.snapped) / total).toFixed(1)}% snapped)`,
);
for (const r of regions) {
  const n = people[r.id] ?? 0;
  console.log(
    `${r.id.padEnd(18)} ${(n / 1e6).toFixed(2).padStart(6)}M ${((100 * n) / total).toFixed(1).padStart(5)}%`,
  );
}
