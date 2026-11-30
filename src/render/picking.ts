/** Finds the province under a point. Pure; grid-bucketed bounding boxes + exact point-in-polygon. */
import type { ProvinceAsset } from './map';

export interface PickIndex {
  provinces: readonly ProvinceAsset[];
  /** Per province: minLon, minLat, maxLon, maxLat. */
  boxes: Float64Array;
  cellDeg: number;
  lon0: number;
  lat0: number;
  cols: number;
  rows: number;
  /** Province ids whose box overlaps each grid cell. */
  buckets: number[][];
}

export function buildPickIndex(provinces: readonly ProvinceAsset[], cellDeg = 1): PickIndex {
  const boxes = new Float64Array(provinces.length * 4);
  let lon0 = Infinity;
  let lat0 = Infinity;
  let lon1 = -Infinity;
  let lat1 = -Infinity;
  provinces.forEach((p, id) => {
    let a = Infinity;
    let b = Infinity;
    let c = -Infinity;
    let d = -Infinity;
    for (const poly of p.polygons) {
      const ring = poly[0] ?? [];
      for (let i = 0; i < ring.length; i += 2) {
        const x = ring[i] ?? 0;
        const y = ring[i + 1] ?? 0;
        if (x < a) a = x;
        if (x > c) c = x;
        if (y < b) b = y;
        if (y > d) d = y;
      }
    }
    boxes.set([a, b, c, d], id * 4);
    lon0 = Math.min(lon0, a);
    lat0 = Math.min(lat0, b);
    lon1 = Math.max(lon1, c);
    lat1 = Math.max(lat1, d);
  });
  const cols = Math.max(1, Math.ceil((lon1 - lon0) / cellDeg));
  const rows = Math.max(1, Math.ceil((lat1 - lat0) / cellDeg));
  const buckets: number[][] = Array.from({ length: cols * rows }, () => []);
  for (let id = 0; id < provinces.length; id++) {
    const c0 = Math.floor(((boxes[id * 4] ?? 0) - lon0) / cellDeg);
    const r0 = Math.floor(((boxes[id * 4 + 1] ?? 0) - lat0) / cellDeg);
    const c1 = Math.min(cols - 1, Math.floor(((boxes[id * 4 + 2] ?? 0) - lon0) / cellDeg));
    const r1 = Math.min(rows - 1, Math.floor(((boxes[id * 4 + 3] ?? 0) - lat0) / cellDeg));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) buckets[r * cols + c]?.push(id);
  }
  return { provinces, boxes, cellDeg, lon0, lat0, cols, rows, buckets };
}

/** Province id at [lon, lat], or -1 (sea / off-map). */
export function pick(index: PickIndex, lon: number, lat: number): number {
  const c = Math.floor((lon - index.lon0) / index.cellDeg);
  const r = Math.floor((lat - index.lat0) / index.cellDeg);
  if (c < 0 || r < 0 || c >= index.cols || r >= index.rows) return -1;
  for (const id of index.buckets[r * index.cols + c] ?? []) {
    const b = id * 4;
    if (
      lon < (index.boxes[b] ?? 0) ||
      lat < (index.boxes[b + 1] ?? 0) ||
      lon > (index.boxes[b + 2] ?? 0) ||
      lat > (index.boxes[b + 3] ?? 0)
    ) {
      continue;
    }
    const province = index.provinces[id];
    if (province && containsPoint(province, lon, lat)) return id;
  }
  return -1;
}

/** Even-odd test over every ring (holes and islands included). */
function containsPoint(province: ProvinceAsset, x: number, y: number): boolean {
  let inside = false;
  for (const poly of province.polygons) {
    for (const ring of poly) {
      const n = ring.length;
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
        const xi = ring[i] ?? 0;
        const yi = ring[i + 1] ?? 0;
        const xj = ring[j] ?? 0;
        const yj = ring[j + 1] ?? 0;
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
  }
  return inside;
}
