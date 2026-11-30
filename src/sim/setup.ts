/**
 * Starting world (DESIGN §3, D21): places cultures by spreading out from their anchors over the
 * adjacency graph, then creates one pop per (culture, job) in each province, sized from the
 * culture's lifestyle and the province's terrain. Fully determined by map + content (no RNG).
 */
import type { Content } from './content';
import type { MapData, MapProvince } from './map';
import { addPop, type Job, type SimState } from './state';

/** No culture (unreachable province, e.g. an isolated island). */
export const NO_CULTURE = -1;

export interface CulturePlacement {
  /** Main culture per province, or NO_CULTURE. */
  main: Int32Array;
  /** Second culture per province, or NO_CULTURE. */
  minority: Int32Array;
  /** Share of the province's people in the minority culture, 0–maxMinorityShare. */
  minorityShare: Float64Array;
}

const KM_PER_DEG_LAT = 110.57;
const KM_PER_DEG_LON_EQUATOR = 111.32;

/** Straight-line km between two points (equirectangular; fine at these distances). */
export function distanceKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const kmX = KM_PER_DEG_LON_EQUATOR * Math.cos((((lat1 + lat2) / 2) * Math.PI) / 180);
  return Math.hypot((lon2 - lon1) * kmX, (lat2 - lat1) * KM_PER_DEG_LAT);
}

/**
 * Each culture spreads from the provinces nearest its anchors at a cost of km travelled, made
 * dearer by desert, mountains and sea crossings. A province takes the cheapest culture (ties: lower
 * id); the runner-up gets a minority share if it is within `minorityKm` of the winner.
 */
export function placeCultures(map: MapData, content: Content): CulturePlacement {
  const provinces = map.provinces;
  const n = provinces.length;
  const { desertCost, mountainCost, seaCost, minorityKm, maxMinorityShare } = content.start;
  const roughness = (p: MapProvince): number =>
    1 + desertCost * p.desert + mountainCost * p.mountain;
  const edgeCost = (a: MapProvince, b: MapProvince, sea: boolean): number =>
    distanceKm(a.lon, a.lat, b.lon, b.lat) *
    ((roughness(a) + roughness(b)) / 2) *
    (sea ? seaCost : 1);

  const best = new Float64Array(n).fill(Infinity);
  const second = new Float64Array(n).fill(Infinity);
  const main = new Int32Array(n).fill(NO_CULTURE);
  const minority = new Int32Array(n).fill(NO_CULTURE);
  const cost = new Float64Array(n);
  const done = new Uint8Array(n);
  content.cultures.forEach((culture, c) => {
    cost.fill(Infinity);
    done.fill(0);
    for (const [lon, lat] of culture.anchors) cost[nearestProvince(map, lon, lat)] = 0;
    // Dijkstra, O(n²): runs once per culture at world setup on a few hundred provinces.
    for (;;) {
      let u = -1;
      for (let i = 0; i < n; i++) {
        if (
          done[i] === 0 &&
          (cost[i] ?? Infinity) < Infinity &&
          (u < 0 || (cost[i] ?? 0) < (cost[u] ?? 0))
        )
          u = i;
      }
      if (u < 0) break;
      done[u] = 1;
      const pu = provinces[u];
      if (!pu) break;
      for (let s = 0; s < 2; s++) {
        const sea = s === 1;
        for (const v of sea ? pu.seaNeighbours : pu.neighbours) {
          const pv = provinces[v];
          if (!pv || done[v] === 1) continue;
          const next = (cost[u] ?? Infinity) + edgeCost(pu, pv, sea);
          if (next < (cost[v] ?? Infinity)) cost[v] = next;
        }
      }
    }
    for (let p = 0; p < n; p++) {
      const k = cost[p] ?? Infinity;
      if (k === Infinity) continue;
      if (k < (best[p] ?? Infinity)) {
        second[p] = best[p] ?? Infinity;
        minority[p] = main[p] ?? NO_CULTURE;
        best[p] = k;
        main[p] = c;
      } else if (k < (second[p] ?? Infinity)) {
        second[p] = k;
        minority[p] = c;
      }
    }
  });

  const minorityShare = new Float64Array(n);
  for (let p = 0; p < n; p++) {
    const gap = (second[p] ?? Infinity) - (best[p] ?? Infinity);
    if (minority[p] === NO_CULTURE || !(gap < minorityKm)) {
      minority[p] = NO_CULTURE;
      continue;
    }
    minorityShare[p] = maxMinorityShare * (1 - gap / minorityKm);
  }
  return { main, minority, minorityShare };
}

/** People a province holds at start if all of it lives by `lifestyle` (index into lifestyles). */
export function startingPeople(province: MapProvince, content: Content, lifestyle: number): number {
  const s = content.start;
  const l = s.lifestyles[lifestyle];
  if (!l) return 0;
  const open = Math.max(
    s.desertDensity * s.mountainDensity,
    1 - province.desert * (1 - s.desertDensity) - province.mountain * (1 - s.mountainDensity),
  );
  return province.areaKm2 * l.density * open + province.riverKm * l.riverPerKm;
}

/** Fills an empty state with the starting pops. */
export function populate(state: SimState, map: MapData, content: Content): void {
  const placement = placeCultures(map, content);
  for (let p = 0; p < map.provinces.length; p++) {
    const province = map.provinces[p];
    const main = placement.main[p] ?? NO_CULTURE;
    if (!province || main === NO_CULTURE) continue;
    const minority = placement.minority[p] ?? NO_CULTURE;
    const share = minority === NO_CULTURE ? 0 : (placement.minorityShare[p] ?? 0);
    addCulture(state, province, content, main, 1 - share);
    if (minority !== NO_CULTURE) addCulture(state, province, content, minority, share);
  }
}

function addCulture(
  state: SimState,
  province: MapProvince,
  content: Content,
  cultureId: number,
  share: number,
): void {
  const culture = content.cultures[cultureId];
  if (!culture) return;
  const people = startingPeople(province, content, culture.lifestyle) * share;
  const jobs = content.start.lifestyles[culture.lifestyle]?.jobs ?? [];
  for (let job = 0; job < jobs.length; job++) {
    const size = Math.round(people * (jobs[job] ?? 0));
    if (size < 1) continue;
    addPop(state.pops, {
      province: province.id,
      culture: cultureId,
      religion: culture.religion,
      job: job as Job,
      size,
      wealth: 0,
      needsMet: 1,
      unrest: 0,
    });
  }
}

/** Province whose centre is nearest to a point (ties: lower id). */
export function nearestProvince(map: MapData, lon: number, lat: number): number {
  let bestId = 0;
  let bestKm = Infinity;
  for (const p of map.provinces) {
    const km = distanceKm(lon, lat, p.lon, p.lat);
    if (km < bestKm) {
      bestKm = km;
      bestId = p.id;
    }
  }
  return bestId;
}
