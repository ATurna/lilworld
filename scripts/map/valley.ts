/**
 * Cradle river valley zone (D7): grid cells within ~50 km of a cradle river. Pure; no I/O.
 * The zone edge wobbles with deterministic noise so valley borders don't look ruler-drawn.
 */
import { valueNoise } from './partition.ts';

/** Valley half-width, km, and ± wobble of that width (fraction). */
export const VALLEY_KM = 50;
export const VALLEY_WOBBLE = 0.3;
/** Wobble wavelength, km. */
const WOBBLE_WAVELENGTH_KM = 120;

/** Lon/lat grid: cell (c, r) has its centre at (x0 + (c + 0.5) * cell, y0 + (r + 0.5) * cell). */
export interface LonLatGrid {
  cols: number;
  rows: number;
  x0: number;
  y0: number;
  cell: number;
}

const KM_PER_DEG_LAT = 110.57;
const KM_PER_DEG_LON_EQ = 111.32;

/** Marks the cells each polyline ([lon, lat] points) passes through. */
export function rasterizeLines(lines: readonly (readonly number[][])[], g: LonLatGrid): Uint8Array {
  const mask = new Uint8Array(g.cols * g.rows);
  for (const line of lines) {
    for (let p = 1; p < line.length; p++) {
      const [ax = 0, ay = 0] = line[p - 1] ?? [];
      const [bx = 0, by = 0] = line[p] ?? [];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (g.cell / 3)));
      for (let s = 0; s <= steps; s++) {
        const c = Math.floor((ax + ((bx - ax) * s) / steps - g.x0) / g.cell);
        const r = Math.floor((ay + ((by - ay) * s) / steps - g.y0) / g.cell);
        if (c >= 0 && r >= 0 && c < g.cols && r < g.rows) mask[r * g.cols + c] = 1;
      }
    }
  }
  return mask;
}

/**
 * Approximate distance (km) from every cell to the nearest source cell: two-pass chamfer transform
 * with per-row east–west scale (cos latitude). Infinity if there are no source cells.
 */
export function distanceKm(source: Uint8Array, g: LonLatGrid): Float64Array {
  const { cols, rows } = g;
  const dist = new Float64Array(cols * rows).fill(Infinity);
  for (let i = 0; i < source.length; i++) if (source[i] === 1) dist[i] = 0;
  const dy = g.cell * KM_PER_DEG_LAT;
  const dxAt = (r: number): number =>
    g.cell * KM_PER_DEG_LON_EQ * Math.cos(((g.y0 + (r + 0.5) * g.cell) * Math.PI) / 180);
  const relax = (i: number, j: number, step: number): void => {
    const d = (dist[j] ?? Infinity) + step;
    if (d < (dist[i] ?? Infinity)) dist[i] = d;
  };
  // Forward pass: neighbours above and to the left. Backward: below and to the right.
  for (let r = 0; r < rows; r++) {
    const dx = dxAt(r);
    const diag = Math.hypot(dx, dy);
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (c > 0) relax(i, i - 1, dx);
      if (r > 0) {
        relax(i, i - cols, dy);
        if (c > 0) relax(i, i - cols - 1, diag);
        if (c < cols - 1) relax(i, i - cols + 1, diag);
      }
    }
  }
  for (let r = rows - 1; r >= 0; r--) {
    const dx = dxAt(r);
    const diag = Math.hypot(dx, dy);
    for (let c = cols - 1; c >= 0; c--) {
      const i = r * cols + c;
      if (c < cols - 1) relax(i, i + 1, dx);
      if (r < rows - 1) {
        relax(i, i + cols, dy);
        if (c > 0) relax(i, i + cols - 1, diag);
        if (c < cols - 1) relax(i, i + cols + 1, diag);
      }
    }
  }
  return dist;
}

/** Valley mask: 1 where the distance to a river is within VALLEY_KM ± wobble. */
export function valleyMask(rivers: Uint8Array, g: LonLatGrid, seed: number): Uint8Array {
  const dist = distanceKm(rivers, g);
  const mask = new Uint8Array(g.cols * g.rows);
  for (let r = 0; r < g.rows; r++) {
    const yKm = (g.y0 + (r + 0.5) * g.cell) * KM_PER_DEG_LAT;
    for (let c = 0; c < g.cols; c++) {
      const i = r * g.cols + c;
      // Global km coordinates (scaled at ~35°N) so the wobble is stable across grids.
      const xKm = (g.x0 + (c + 0.5) * g.cell) * KM_PER_DEG_LON_EQ * Math.cos((35 * Math.PI) / 180);
      const width =
        VALLEY_KM *
        (1 +
          VALLEY_WOBBLE * valueNoise(xKm / WOBBLE_WAVELENGTH_KM, yKm / WOBBLE_WAVELENGTH_KM, seed));
      if ((dist[i] ?? Infinity) <= width) mask[i] = 1;
    }
  }
  return mask;
}
