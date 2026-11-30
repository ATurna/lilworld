/**
 * Region size rebalance (D7, D13): pure helpers for the map build.
 * Merge small regions into same-country neighbours; plan splits of large ones.
 * No I/O, no mapshaper — the build script does the geometry operations.
 */

/** Target region size, km². Regions below MERGE_BELOW merge; above SPLIT_ABOVE split. */
export const MERGE_BELOW_KM2 = 20_000;
export const SPLIT_ABOVE_KM2 = 60_000;
/** Only islands smaller than this join a same-country region across the sea; bigger ones (Crete) stay. */
export const ISLAND_MERGE_BELOW_KM2 = 2_000;
export const SPLIT_TARGET_KM2 = 30_000;
/** Deserts may stay larger (DESIGN §1): sparse and slow to cross. */
export const DESERT_SPLIT_ABOVE_KM2 = 200_000;
export const DESERT_SPLIT_TARGET_KM2 = 120_000;

/** Rough desert zones [minLon, minLat, maxLon, maxLat]; a region is desert if its centre is inside one. */
export const DESERT_BOXES: readonly (readonly [number, number, number, number])[] = [
  [-17, 16, 37, 30.5], // Sahara and Nubian desert
  [36, 16, 56, 31], // Arabian interior and Rub' al Khali
  [37, 31, 42, 35], // Syrian desert
  [53, 28, 62, 36], // Dasht-e Kavir and Dasht-e Lut
  [55, 37, 66, 44], // Karakum and Kyzylkum
  [69, 24, 74, 29], // Thar
];

const EARTH_RADIUS_M = 6_378_137;
const RAD = Math.PI / 180;

/** Spherical area of a GeoJSON ring ([lon, lat] points) in km², unsigned. */
export function ringAreaKm2(ring: readonly (readonly number[])[]): number {
  let sum = 0;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    if (!a || !b) continue;
    const [x1 = 0, y1 = 0] = a;
    const [x2 = 0, y2 = 0] = b;
    sum += (x2 - x1) * RAD * (2 + Math.sin(y1 * RAD) + Math.sin(y2 * RAD));
  }
  return Math.abs((sum * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2) / 1e6;
}

/** Area of polygons (outer ring minus holes) in km². */
export function polygonsAreaKm2(
  polygons: readonly (readonly (readonly (readonly number[])[])[])[],
): number {
  let total = 0;
  for (const poly of polygons) {
    for (let r = 0; r < poly.length; r++) {
      const ring = poly[r];
      if (!ring) continue;
      total += r === 0 ? ringAreaKm2(ring) : -ringAreaKm2(ring);
    }
  }
  return total;
}

export function isDesert(centerLon: number, centerLat: number): boolean {
  for (const [x0, y0, x1, y1] of DESERT_BOXES) {
    if (centerLon >= x0 && centerLon <= x1 && centerLat >= y0 && centerLat <= y1) return true;
  }
  return false;
}

/** How many pieces a region of this size should be split into (1 = keep whole). */
export function splitCount(areaKm2: number, desert: boolean): number {
  const above = desert ? DESERT_SPLIT_ABOVE_KM2 : SPLIT_ABOVE_KM2;
  const target = desert ? DESERT_SPLIT_TARGET_KM2 : SPLIT_TARGET_KM2;
  return areaKm2 > above ? Math.max(2, Math.round(areaKm2 / target)) : 1;
}

export interface MergeRegion {
  areaKm2: number;
  country: string;
  /** Stable sort key (e.g. Natural Earth adm1_code) for deterministic results. */
  code: string;
  neighbours: readonly number[];
  /** Fallback when no touching same-country neighbour exists (islands): regions a short sea hop away. */
  nearby: readonly number[];
}

/**
 * Greedy merge: repeatedly take the smallest group under MERGE_BELOW_KM2 and join it to its
 * smallest same-country neighbour group (or, failing that, a nearby one across the sea). Returns a
 * group index per region (0..groups-1, in order of first appearance). Regions with neither stay alone.
 */
export function planMerges(regions: readonly MergeRegion[]): number[] {
  const parent = regions.map((_, i) => i);
  const area = regions.map((r) => r.areaKm2);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root] ?? root;
    let cur = i;
    while (parent[cur] !== root) {
      const next = parent[cur] ?? root;
      parent[cur] = root;
      cur = next;
    }
    return root;
  };
  const members = regions.map((_, i) => [i]);
  const stuck = new Set<number>();

  for (;;) {
    // Smallest mergeable group root (deterministic tie-break by code).
    let best = -1;
    for (let i = 0; i < regions.length; i++) {
      if (find(i) !== i || stuck.has(i) || (area[i] ?? 0) >= MERGE_BELOW_KM2) continue;
      if (best < 0 || isSmaller(i, best)) best = i;
    }
    if (best < 0) break;

    // Smallest same-country neighbouring group; nearby (sea) groups only if none touch.
    let target = -1;
    for (const key of ['neighbours', 'nearby'] as const) {
      if (key === 'nearby' && (area[best] ?? 0) >= ISLAND_MERGE_BELOW_KM2) break;
      for (const m of members[best] ?? []) {
        for (const n of regions[m]?.[key] ?? []) {
          const root = find(n);
          if (root === best || regions[n]?.country !== regions[best]?.country) continue;
          if (target < 0 || isSmaller(root, target)) target = root;
        }
      }
      if (target >= 0) break;
    }
    if (target < 0) {
      stuck.add(best);
      continue;
    }
    // Merge best into target.
    parent[best] = target;
    area[target] = (area[target] ?? 0) + (area[best] ?? 0);
    members[target]?.push(...(members[best] ?? []));
    members[best] = [];
  }

  const groupOf = new Map<number, number>();
  return regions.map((_, i) => {
    const root = find(i);
    let g = groupOf.get(root);
    if (g === undefined) {
      g = groupOf.size;
      groupOf.set(root, g);
    }
    return g;
  });

  function isSmaller(a: number, b: number): boolean {
    const da = area[a] ?? 0;
    const db = area[b] ?? 0;
    if (da !== db) return da < db;
    return (regions[a]?.code ?? '') < (regions[b]?.code ?? '');
  }
}

type Ring = number[][];

/** Clips a ring to the half-plane coord[axis] <= c (keepBelow) or >= c. Sutherland–Hodgman. */
export function clipRing(
  ring: readonly (readonly number[])[],
  axis: 0 | 1,
  c: number,
  keepBelow: boolean,
): Ring {
  const out: Ring = [];
  const inside = (p: readonly number[]): boolean =>
    keepBelow ? (p[axis] ?? 0) <= c : (p[axis] ?? 0) >= c;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const cur = ring[i];
    const prev = ring[(i + n - 1) % n];
    if (!cur || !prev) continue;
    const curIn = inside(cur);
    const prevIn = inside(prev);
    if (curIn !== prevIn) {
      const t = (c - (prev[axis] ?? 0)) / ((cur[axis] ?? 0) - (prev[axis] ?? 0));
      out.push([
        (prev[0] ?? 0) + t * ((cur[0] ?? 0) - (prev[0] ?? 0)),
        (prev[1] ?? 0) + t * ((cur[1] ?? 0) - (prev[1] ?? 0)),
      ]);
    }
    if (curIn) out.push([cur[0] ?? 0, cur[1] ?? 0]);
  }
  return out;
}

/** Area (km²) of the part of `polygons` on the low side of coord[axis] = c. */
export function areaBelowKm2(
  polygons: readonly (readonly (readonly (readonly number[])[])[])[],
  axis: 0 | 1,
  c: number,
): number {
  let total = 0;
  for (const poly of polygons) {
    for (let r = 0; r < poly.length; r++) {
      const ring = poly[r];
      if (!ring) continue;
      const a = ringAreaKm2(clipRing(ring, axis, c, true));
      total += r === 0 ? a : -a;
    }
  }
  return total;
}

/**
 * Cut position along `axis` so that the low side holds `fraction` of the area (binary search).
 * Clipping area is exact for any polygon, so this is accurate even for concave shapes.
 */
export function findCut(
  polygons: readonly (readonly (readonly (readonly number[])[])[])[],
  axis: 0 | 1,
  lo: number,
  hi: number,
  fraction: number,
): number {
  const total = polygonsAreaKm2(polygons);
  let a = lo;
  let b = hi;
  for (let i = 0; i < 40; i++) {
    const mid = (a + b) / 2;
    if (areaBelowKm2(polygons, axis, mid) < fraction * total) a = mid;
    else b = mid;
  }
  return (a + b) / 2;
}
