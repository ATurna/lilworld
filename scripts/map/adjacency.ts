/**
 * Province adjacency (D7): land borders come from shared topology in the build; this module finds
 * short sea straits and resolves named sea routes. Pure; no I/O.
 */

/** Coasts closer than this (km) across open sea count as a strait. */
export const STRAIT_KM = 50;

export interface AdjacencyProvince {
  /** Polygons → rings → flat [lon, lat, ...]. */
  polygons: readonly (readonly (readonly number[])[])[];
}

/** Province id at [lon, lat]; -1 at sea; -2 on land outside the map (it blocks straits too). */
export type PickFn = (lon: number, lat: number) => number;

function distKm(ax: number, ay: number, bx: number, by: number): number {
  const kx = 111.32 * Math.cos((((ay + by) / 2) * Math.PI) / 180);
  return Math.hypot((bx - ax) * kx, (by - ay) * 110.57);
}

/**
 * Pairs of provinces whose boundaries come within STRAIT_KM across open sea. The closest vertex pair
 * is sampled along its length: any point inside a third province rejects the pair (that is land, not
 * a strait). Pairs with no sea sample (touching but not sharing topology) are returned as `land`.
 */
export function findStraits(
  provinces: readonly AdjacencyProvince[],
  landNeighbours: readonly (readonly number[])[],
  pick: PickFn,
): { sea: [number, number][]; land: [number, number][] } {
  const cell = 0.5; // degrees; ≥ STRAIT_KM at these latitudes
  const buckets = new Map<string, number[]>(); // flat [province, lon, lat, ...]
  provinces.forEach((p, id) => {
    for (const poly of p.polygons) {
      for (const ring of poly) {
        for (let i = 0; i + 1 < ring.length; i += 2) {
          const x = ring[i] ?? 0;
          const y = ring[i + 1] ?? 0;
          const key = `${String(Math.floor(x / cell))},${String(Math.floor(y / cell))}`;
          let list = buckets.get(key);
          if (!list) {
            list = [];
            buckets.set(key, list);
          }
          list.push(id, x, y);
        }
      }
    }
  });

  const isLand = new Set<string>();
  landNeighbours.forEach((list, a) => {
    for (const b of list) isLand.add(`${String(a)},${String(b)}`);
  });
  // Closest vertex pair per province pair (a < b).
  const closest = new Map<string, [number, number, number, number, number]>();
  for (const [key, list] of [...buckets.entries()].sort((p, q) => (p[0] < q[0] ? -1 : 1))) {
    const [cx = 0, cy = 0] = key.split(',').map(Number);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const other = buckets.get(`${String(cx + dx)},${String(cy + dy)}`);
        if (!other) continue;
        for (let i = 0; i < list.length; i += 3) {
          const a = list[i] ?? 0;
          for (let j = 0; j < other.length; j += 3) {
            const b = other[j] ?? 0;
            if (b <= a || isLand.has(`${String(a)},${String(b)}`)) continue;
            const ax = list[i + 1] ?? 0;
            const ay = list[i + 2] ?? 0;
            const bx = other[j + 1] ?? 0;
            const by = other[j + 2] ?? 0;
            const d = distKm(ax, ay, bx, by);
            if (d > STRAIT_KM) continue;
            const pairKey = `${String(a)},${String(b)}`;
            const cur = closest.get(pairKey);
            if (!cur || d < cur[0]) closest.set(pairKey, [d, ax, ay, bx, by]);
          }
        }
      }
    }
  }

  const sea: [number, number][] = [];
  const land: [number, number][] = [];
  for (const [pairKey, [, ax, ay, bx, by]] of [...closest.entries()].sort((p, q) =>
    p[0] < q[0] ? -1 : 1,
  )) {
    const [a = 0, b = 0] = pairKey.split(',').map(Number);
    let sawSea = false;
    let blocked = false;
    for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) {
      const id = pick(ax + (bx - ax) * t, ay + (by - ay) * t);
      if (id === -1) sawSea = true;
      else if (id !== a && id !== b) blocked = true; // a third province or off-map land
    }
    if (blocked) continue;
    (sawSea ? sea : land).push([a, b]);
  }
  return { sea, land };
}

export interface SeaRoute {
  name: string;
  from: [number, number];
  to: [number, number];
}

/** Resolves routes to province pairs; throws with the route name if an endpoint is at sea. */
export function resolveRoutes(routes: readonly SeaRoute[], pick: PickFn): [number, number][] {
  return routes.map((r) => {
    const a = pick(r.from[0], r.from[1]);
    const b = pick(r.to[0], r.to[1]);
    if (a < 0 || b < 0) {
      throw new Error(`Sea route "${r.name}": ${a < 0 ? 'from' : 'to'} point is not on land`);
    }
    if (a === b) throw new Error(`Sea route "${r.name}": both ends are in the same province`);
    return [a, b];
  });
}

/** Validates the sea-routes JSON shape (CLAUDE.md rule 4: data validated on load). */
export function parseSeaRoutes(json: unknown): SeaRoute[] {
  const routes = (json as { routes?: unknown }).routes;
  if (!Array.isArray(routes)) throw new Error('sea-routes.json: "routes" must be an array');
  return routes.map((r: unknown, i) => {
    const o = r as { name?: unknown; from?: unknown; to?: unknown };
    const isPoint = (p: unknown): p is [number, number] =>
      Array.isArray(p) &&
      p.length === 2 &&
      p.every((n) => typeof n === 'number' && Number.isFinite(n));
    if (typeof o.name !== 'string' || !o.name || !isPoint(o.from) || !isPoint(o.to)) {
      throw new Error(
        `sea-routes.json: route ${String(i)} needs name, from [lon, lat], to [lon, lat]`,
      );
    }
    return { name: o.name, from: o.from, to: o.to };
  });
}
