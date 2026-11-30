/**
 * Region size rebalance (D7, D13): pure helpers for the map build.
 * Merge small regions into same-country neighbours; decide how many pieces large ones split into
 * (the split itself is in partition.ts). No I/O, no mapshaper.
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
