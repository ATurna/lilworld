/**
 * Region size rebalance (D7, D13): pure helpers for the map build.
 * Merge small regions into same-country neighbours; decide how many pieces large ones split into
 * (the split itself is in partition.ts). No I/O, no mapshaper.
 */

/** Density class of a region (D7): sets its target size. */
export type Density = 'valley' | 'normal' | 'steppe' | 'desert';

/**
 * Size rules per density class, km². Regions below `mergeBelow` merge; above `splitAbove` they
 * split into ~`target` pieces. Valleys: within ~50 km of a cradle river. Deserts may stay larger
 * (DESIGN §1): sparse and slow to cross. Steppe is coarse: open grassland, herders.
 */
export const DENSITY: Record<Density, { mergeBelow: number; splitAbove: number; target: number }> =
  {
    valley: { mergeBelow: 5_000, splitAbove: 12_000, target: 7_500 },
    normal: { mergeBelow: 20_000, splitAbove: 60_000, target: 30_000 },
    steppe: { mergeBelow: 60_000, splitAbove: 120_000, target: 80_000 },
    desert: { mergeBelow: 20_000, splitAbove: 200_000, target: 120_000 },
  };
/**
 * Tiny regions (below this) may also merge across the sea (islands) and, failing a same-country
 * option, across country lines (microstates; D7). Bigger islands like Crete stay separate.
 */
export const TINY_BELOW_KM2 = 2_000;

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
export function splitCount(areaKm2: number, density: Density): number {
  const { splitAbove, target } = DENSITY[density];
  return areaKm2 > splitAbove ? Math.max(2, Math.round(areaKm2 / target)) : 1;
}

export interface MergeRegion {
  areaKm2: number;
  country: string;
  density: Density;
  /** Stable sort key (e.g. Natural Earth adm1_code) for deterministic results. */
  code: string;
  neighbours: readonly number[];
  /** Regions a short sea hop away (any country); used only for tiny regions. */
  nearby: readonly number[];
}

/**
 * Greedy merge: repeatedly take the smallest group under its density's `mergeBelow` (the group
 * keeps its root region's density) and join it to its smallest same-country neighbour group,
 * preferring one of the same density. Tiny groups (< TINY_BELOW_KM2) fall back to, in order:
 * any country by land, same country across the sea, any country across the sea. Returns a group
 * index per region (0..groups-1, in order of first appearance). Regions with no option stay alone.
 */
/** Land beats sea for tiny regions, so enclaves (Ceuta) join the land around them. */
const MERGE_PASSES = [
  { key: 'neighbours', sameCountry: true, sameDensity: true, tinyOnly: false },
  { key: 'neighbours', sameCountry: true, sameDensity: false, tinyOnly: false },
  { key: 'neighbours', sameCountry: false, sameDensity: false, tinyOnly: true },
  { key: 'nearby', sameCountry: true, sameDensity: false, tinyOnly: true },
  { key: 'nearby', sameCountry: false, sameDensity: false, tinyOnly: true },
] as const;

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
      const density = regions[i]?.density ?? 'normal';
      if (find(i) !== i || stuck.has(i) || (area[i] ?? 0) >= DENSITY[density].mergeBelow) continue;
      if (best < 0 || isSmaller(i, best)) best = i;
    }
    if (best < 0) break;

    // Smallest neighbouring group, trying each pass in order until one finds a target.
    let target = -1;
    const tiny = (area[best] ?? 0) < TINY_BELOW_KM2;
    for (const pass of MERGE_PASSES) {
      if (pass.tinyOnly && !tiny) break;
      for (const m of members[best] ?? []) {
        for (const n of regions[m]?.[pass.key] ?? []) {
          const root = find(n);
          if (root === best) continue;
          if (pass.sameCountry && regions[n]?.country !== regions[best]?.country) continue;
          if (pass.sameDensity && regions[root]?.density !== regions[best]?.density) continue;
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
