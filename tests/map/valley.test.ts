import { describe, expect, test } from 'vitest';
import {
  distanceKm,
  rasterizeLines,
  valleyMask,
  VALLEY_KM,
  VALLEY_WOBBLE,
  type LonLatGrid,
} from '../../scripts/map/valley';

// 0.05° grid around the equator, 6° wide: a north–south river along lon 3.
const g: LonLatGrid = { cols: 120, rows: 40, x0: 0, y0: -1, cell: 0.05 };
const river = rasterizeLines(
  [
    [
      [3.01, -1],
      [3.01, 1],
    ],
  ],
  g,
);
const at = (lon: number, lat: number): number =>
  Math.floor((lat - g.y0) / g.cell) * g.cols + Math.floor((lon - g.x0) / g.cell);

describe('valley zone (D7)', () => {
  test('rasterizes the river line', () => {
    expect(river[at(3.01, 0)]).toBe(1);
    expect(river[at(2.5, 0)]).toBe(0);
  });

  test('distance grows ~111 km per degree away from the river', () => {
    const d = distanceKm(river, g);
    expect(d[at(3.01, 0)]).toBe(0);
    // ~1° east of the river cell (cell centres are 0.025° off the line).
    expect(d[at(4.01, 0)]).toBeGreaterThan(105);
    expect(d[at(4.01, 0)]).toBeLessThan(115);
  });

  test('mask covers ~50 km either side, never beyond the wobble limit', () => {
    const mask = valleyMask(river, g, 3500);
    const degMin = (VALLEY_KM * (1 - VALLEY_WOBBLE)) / 111.32;
    const degMax = (VALLEY_KM * (1 + VALLEY_WOBBLE)) / 111.32;
    for (let lat = -0.9; lat < 0.9; lat += 0.1) {
      expect(mask[at(3.01, lat)]).toBe(1);
      expect(mask[at(3.01 + degMin - 0.06, lat)]).toBe(1);
      expect(mask[at(3.01 - degMin + 0.06, lat)]).toBe(1);
      expect(mask[at(3.01 + degMax + 0.06, lat)]).toBe(0);
      expect(mask[at(3.01 - degMax - 0.06, lat)]).toBe(0);
    }
  });

  test('is deterministic', () => {
    expect(valleyMask(river, g, 3500)).toEqual(valleyMask(river, g, 3500));
  });
});
