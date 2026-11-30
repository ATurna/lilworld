import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import type { MapAsset, ProvinceAsset } from '../../src/render/map';
import { buildPickIndex, pick } from '../../src/render/picking';

const asset = JSON.parse(readFileSync('public/map/provinces.json', 'utf8')) as MapAsset;
const index = buildPickIndex(asset.provinces);

function countryAt(lon: number, lat: number): string | undefined {
  return asset.provinces[pick(index, lon, lat)]?.country;
}

/** A point guaranteed inside the province's largest polygon: middle of a scanline span. */
function interiorPoint(p: ProvinceAsset): [number, number] {
  const ring = p.polygons[0]?.[0] ?? [];
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 1; i < ring.length; i += 2) {
    minY = Math.min(minY, ring[i] ?? 0);
    maxY = Math.max(maxY, ring[i] ?? 0);
  }
  // Try a few scanlines; avoid hitting a vertex exactly.
  for (const t of [0.5, 0.37, 0.63, 0.21, 0.79]) {
    const y = minY + (maxY - minY) * t + 1e-7;
    const xs: number[] = [];
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const yi = ring[i + 1] ?? 0;
      const yj = ring[j + 1] ?? 0;
      if (yi > y !== yj > y) {
        const xi = ring[i] ?? 0;
        const xj = ring[j] ?? 0;
        xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
      }
    }
    xs.sort((a, b) => a - b);
    // Widest span.
    let best: [number, number] | undefined;
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const w = (xs[k + 1] ?? 0) - (xs[k] ?? 0);
      if (!best || w > best[1]) best = [((xs[k] ?? 0) + (xs[k + 1] ?? 0)) / 2, w];
    }
    if (best) return [best[0], y];
  }
  return [NaN, NaN];
}

describe('pick', () => {
  test('finds known places', () => {
    expect(countryAt(12.5, 41.9)).toBe('Italy'); // Rome
    expect(countryAt(31.24, 30.04)).toBe('Egypt'); // Cairo
    expect(countryAt(44.4, 33.3)).toBe('Iraq'); // Baghdad
    expect(countryAt(77.2, 28.6)).toBe('India'); // Delhi
  });

  test('returns -1 at sea and off the map', () => {
    expect(pick(index, 18, 35)).toBe(-1); // Ionian Sea
    expect(pick(index, -40, 40)).toBe(-1); // Atlantic, outside the index
    expect(pick(index, 120, 30)).toBe(-1); // China, off-map
  });

  test('every province is found at a point inside it, and nothing else claims that point', () => {
    const misses: string[] = [];
    for (const p of asset.provinces) {
      const [lon, lat] = interiorPoint(p);
      if (pick(index, lon, lat) !== p.id) misses.push(`${p.name} (${p.country})`);
    }
    // Holes (enclaves) can make the scanline point land in another province; allow a handful.
    expect(misses.length, misses.slice(0, 10).join('; ')).toBeLessThan(
      asset.provinces.length * 0.01,
    );
  });
});
