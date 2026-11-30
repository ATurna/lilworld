import { describe, expect, test } from 'vitest';
import {
  clampPan,
  fitCamera,
  projectRing,
  screenToLonLat,
  zoomAt,
  type Bounds,
  type Camera,
} from '../../src/render/camera';

function project(lon: number, lat: number): [number, number] {
  const out: number[] = [];
  projectRing([lon, lat], out);
  return [out[0] ?? NaN, out[1] ?? NaN];
}

const bounds: Bounds = { minX: -20, minY: -60, maxX: 80, maxY: 10 };

describe('projection', () => {
  test('places known cities correctly relative to each other', () => {
    const rome = project(12.5, 41.9);
    const athens = project(23.7, 38.0);
    const cairo = project(31.2, 30.0);
    expect(athens[0]).toBeGreaterThan(rome[0]); // Athens is east of Rome
    expect(cairo[1]).toBeGreaterThan(athens[1]); // Cairo is south (screen y grows downward)
  });

  test('scales longitude by cos(35°)', () => {
    expect(project(10, 0)[0]).toBeCloseTo(10 * Math.cos((35 * Math.PI) / 180));
  });
});

describe('camera', () => {
  test('fitCamera centres the bounds in the viewport', () => {
    const cam = fitCamera(bounds, 1000, 800);
    const cx = ((bounds.minX + bounds.maxX) / 2) * cam.scale + cam.x;
    const cy = ((bounds.minY + bounds.maxY) / 2) * cam.scale + cam.y;
    expect(cx).toBeCloseTo(500);
    expect(cy).toBeCloseTo(400);
    expect((bounds.maxX - bounds.minX) * cam.scale).toBeLessThanOrEqual(1000);
  });

  test('zoomAt keeps the world point under the cursor fixed', () => {
    const cam: Camera = { x: 100, y: 50, scale: 4 };
    const sx = 321;
    const sy = 123;
    const before = [(sx - cam.x) / cam.scale, (sy - cam.y) / cam.scale];
    zoomAt(cam, sx, sy, 2.5, { min: 1, max: 100 });
    expect(cam.scale).toBe(10);
    expect((sx - cam.x) / cam.scale).toBeCloseTo(before[0] ?? NaN);
    expect((sy - cam.y) / cam.scale).toBeCloseTo(before[1] ?? NaN);
  });

  test('zoomAt clamps the scale to the limits', () => {
    const cam: Camera = { x: 0, y: 0, scale: 4 };
    zoomAt(cam, 0, 0, 1000, { min: 2, max: 20 });
    expect(cam.scale).toBe(20);
    zoomAt(cam, 0, 0, 0.0001, { min: 2, max: 20 });
    expect(cam.scale).toBe(2);
  });

  test('clampPan keeps part of the map on screen', () => {
    const cam: Camera = { x: -1e6, y: 1e6, scale: 5 };
    clampPan(cam, bounds, 1000, 800, 80);
    expect(bounds.maxX * cam.scale + cam.x).toBeGreaterThanOrEqual(80); // right edge visible
    expect(bounds.minY * cam.scale + cam.y).toBeLessThanOrEqual(800 - 80); // top edge visible
  });
});

describe('screenToLonLat', () => {
  test('inverts projection and camera', () => {
    const cam: Camera = { x: 120, y: -40, scale: 7 };
    const [x, y] = project(23.7, 38.0);
    const [lon, lat] = screenToLonLat(cam, x * cam.scale + cam.x, y * cam.scale + cam.y);
    expect(lon).toBeCloseTo(23.7);
    expect(lat).toBeCloseTo(38.0);
  });
});
