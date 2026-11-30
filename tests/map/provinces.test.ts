import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { buildPickIndex, pick } from '../../src/render/picking';
import routesJson from '../../src/data/sea-routes.json';

interface MapAsset {
  source: string;
  provinces: {
    id: number;
    name: string;
    country: string;
    areaKm2: number;
    neighbours: number[];
    seaNeighbours: number[];
    polygons: number[][][];
  }[];
}

const raw = readFileSync('public/map/provinces.json');
const asset = JSON.parse(raw.toString('utf8')) as MapAsset;

describe('map asset (public/map/provinces.json)', () => {
  test('is under 5 MB gzipped', () => {
    expect(gzipSync(raw).length).toBeLessThan(5 * 1024 * 1024);
  });

  test('credits the public-domain source', () => {
    expect(asset.source).toMatch(/^Natural Earth .* \(public domain\)$/);
  });

  test('has a plausible number of provinces with sequential ids', () => {
    expect(asset.provinces.length).toBeGreaterThan(500);
    expect(asset.provinces.length).toBeLessThan(1000);
    asset.provinces.forEach((p, i) => {
      expect(p.id).toBe(i);
    });
  });

  test('every province has a name, a country and at least one polygon', () => {
    for (const p of asset.provinces) {
      expect(p.name.trim(), `id ${String(p.id)}`).not.toBe('');
      expect(p.country.trim(), `id ${String(p.id)}`).not.toBe('');
      expect(p.polygons.length, p.name).toBeGreaterThan(0);
    }
  });

  test('region sizes are rebalanced toward 20–40k km², river valleys 5–10k (D7)', () => {
    const areas = asset.provinces.map((p) => p.areaKm2);
    const inTarget = areas.filter(
      (a) => (a >= 20_000 && a <= 60_000) || (a >= 5_000 && a <= 12_000),
    ).length;
    expect(inTarget / areas.length).toBeGreaterThan(0.85);
    expect(Math.max(...areas)).toBeLessThan(300_000); // even deserts get split
  });

  test('density pass: river valleys fine, steppe coarse (D7)', () => {
    const index = buildPickIndex(asset.provinces);
    const areaAt = (lon: number, lat: number): number =>
      asset.provinces[pick(index, lon, lat)]?.areaKm2 ?? -1;
    // Luxor (Nile), Baghdad (Tigris), Nasiriyah (Euphrates), Hyderabad (Indus), Patna (Ganges).
    for (const [lon, lat] of [
      [32.64, 25.69],
      [44.37, 33.31],
      [46.26, 31.04],
      [68.37, 25.39],
      [85.14, 25.6],
    ] as const) {
      expect(areaAt(lon, lat), `${String(lon)}, ${String(lat)}`).toBeGreaterThanOrEqual(4_000);
      expect(areaAt(lon, lat), `${String(lon)}, ${String(lat)}`).toBeLessThanOrEqual(12_000);
    }
    // Kalmykia and southern Ukraine (Kherson) steppe.
    expect(areaAt(45.3, 46.3)).toBeGreaterThan(60_000);
    expect(areaAt(33.6, 46.6)).toBeGreaterThan(60_000);
  });

  test('province names are unique within a country', () => {
    const seen = new Set<string>();
    for (const p of asset.provinces) {
      const key = `${p.name}, ${p.country}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  test('rings are valid and inside the map scope', () => {
    for (const p of asset.provinces) {
      for (const polygon of p.polygons) {
        expect(polygon.length, p.name).toBeGreaterThan(0);
        for (const ring of polygon) {
          expect(ring.length % 2, p.name).toBe(0);
          expect(ring.length, p.name).toBeGreaterThanOrEqual(6);
          for (let i = 0; i < ring.length; i += 2) {
            const lon = ring[i] ?? NaN;
            const lat = ring[i + 1] ?? NaN;
            expect(lon >= -25 && lon <= 95 && lat >= -15 && lat <= 72, p.name).toBe(true);
          }
        }
      }
    }
  });

  test('excludes regions outside the scope', () => {
    const names = new Set(asset.provinces.map((p) => `${p.name}, ${p.country}`));
    expect(names.has('Las Palmas, Spain')).toBe(false);
    expect(names.has('Assam, India')).toBe(false);
    expect(names.has('Moskva, Russia')).toBe(false);
    expect(names.has('Kerala, India')).toBe(true);
    expect(names.has('Crete, Greece')).toBe(true);
  });

  describe('adjacency (D7)', () => {
    const P = asset.provinces;
    const index = buildPickIndex(P);
    const at = (lon: number, lat: number): number => pick(index, lon, lat);

    test('links are symmetric, sorted, never self, and land/sea are disjoint', () => {
      for (const p of P) {
        expect(p.neighbours).toEqual([...p.neighbours].sort((a, b) => a - b));
        expect(p.seaNeighbours).toEqual([...p.seaNeighbours].sort((a, b) => a - b));
        for (const n of p.neighbours) {
          expect(n).not.toBe(p.id);
          expect(P[n]?.neighbours).toContain(p.id);
          expect(p.seaNeighbours).not.toContain(n);
        }
        for (const n of p.seaNeighbours) {
          expect(n).not.toBe(p.id);
          expect(P[n]?.seaNeighbours).toContain(p.id);
        }
      }
    });

    test('known straits and routes exist', () => {
      const sea = (a: [number, number], b: [number, number]): boolean =>
        P[at(...a)]?.seaNeighbours.includes(at(...b)) ?? false;
      expect(sea([-5.9, 36.5], [-5.8, 35.7])).toBe(true); // Gibraltar
      expect(sea([14.5, 37.6], [16.3, 39.3])).toBe(true); // Messina (Sicily – Calabria)
      expect(sea([1.1, 51.1], [1.8, 50.6])).toBe(true); // English Channel
      expect(sea([24.9, 35.2], [22.6, 36.9])).toBe(true); // Crete – Peloponnese
      expect(sea([12.55, 37.8], [10.9, 36.85])).toBe(true); // Sicily – Tunisia
      expect(sea([59.4, 22.4], [67.6, 24.6])).toBe(true); // Magan – Indus delta
    });

    test('every sea route endpoint is on land', () => {
      for (const r of routesJson.routes) {
        expect(at(r.from[0] ?? 0, r.from[1] ?? 0), r.name).toBeGreaterThanOrEqual(0);
        expect(at(r.to[0] ?? 0, r.to[1] ?? 0), r.name).toBeGreaterThanOrEqual(0);
      }
    });

    test('the map is one network except the islands left isolated on purpose', () => {
      const comp = new Array<number>(P.length).fill(-1);
      let count = 0;
      for (let s = 0; s < P.length; s++) {
        if (comp[s] !== -1) continue;
        const stack = [s];
        comp[s] = count;
        while (stack.length > 0) {
          const i = stack.pop() ?? 0;
          for (const j of [...(P[i]?.neighbours ?? []), ...(P[i]?.seaNeighbours ?? [])]) {
            if (comp[j] === -1) {
              comp[j] = count;
              stack.push(j);
            }
          }
        }
        count++;
      }
      const sizes = new Map<number, number>();
      for (const c of comp) sizes.set(c, (sizes.get(c) ?? 0) + 1);
      const main = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      const isolated = P.filter((p) => comp[p.id] !== main).map((p) => p.id);
      // Balearics, Gotland, Socotra: further than 50 km and not on a named route (by choice).
      const allowed = [at(2.9, 39.6), at(18.5, 57.5), at(53.9, 12.5)];
      expect(isolated.sort((a, b) => a - b)).toEqual(allowed.sort((a, b) => a - b));
    });
  });
});
