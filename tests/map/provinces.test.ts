import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';

interface MapAsset {
  source: string;
  provinces: { id: number; name: string; country: string; polygons: number[][][] }[];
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
    expect(asset.provinces.length).toBeGreaterThan(1500);
    expect(asset.provinces.length).toBeLessThan(3000);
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
});
