/**
 * Technology (DESIGN §8, D11, D34). Monthly, each polity with people earns research points:
 * (perPerson × people + perSpecialist × (artisans + priests)) × (1 − average unrest). It saves
 * them toward the cheapest tech it can learn now: not known, prerequisites known, a tin link if
 * the tech needs one. A tech a land or sea neighbour already knows costs × `neighbourFactor`, so
 * inventions spread outward; a tech with `inventedBy` can only be adopted from a neighbour by
 * other culture groups. Once the points reach the cost, the polity learns it (one a month). The
 * first polity in the world to learn a tech is logged as an invention for the chronicle.
 *
 * Bonuses (food, goods, warriors, tax, unrest) are read from a polity's tech mask by the systems
 * that use them (`techBonus`).
 */
import type { Content, Tech, TechBonus } from '../content';
import type { MapData } from '../map';
import { nearestProvince } from '../setup';
import { Job, NO_OWNER, type SimState } from '../state';
import type { System } from '../tick';
import type { PopContext } from './context';

/** Sum of bonus `kind` over the techs in `mask`. */
export function techBonus(techs: readonly Tech[], mask: number, kind: TechBonus): number {
  let sum = 0;
  for (let i = 0; i < techs.length; i++) {
    if ((mask & (1 << i)) !== 0) sum += techs[i]?.bonus[kind] ?? 0;
  }
  return sum;
}

/** Bonus `kind` of polity `polity`'s techs (0 for NO_OWNER). */
export function polityBonus(
  content: Content,
  state: SimState,
  polity: number,
  kind: TechBonus,
): number {
  if (polity === NO_OWNER) return 0;
  return techBonus(content.tech.techs, state.polities.techs[polity] ?? 0, kind);
}

/** 1 for provinces within `tinHops` land or sea steps of a tin site. */
export function tinReach(content: Content, map: MapData): Uint8Array {
  const n = map.provinces.length;
  const dist = new Int32Array(n).fill(-1);
  const queue: number[] = [];
  for (const site of content.tech.tinSites) {
    if (n === 0) break;
    const p = nearestProvince(map, site.lon, site.lat);
    if (dist[p] === -1) {
      dist[p] = 0;
      queue.push(p);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const p = queue[head] ?? 0;
    const d = dist[p] ?? 0;
    if (d >= content.tech.tinHops) continue;
    const province = map.provinces[p];
    if (!province) continue;
    for (const links of [province.neighbours, province.seaNeighbours]) {
      for (const q of links) {
        if (dist[q] !== -1) continue;
        dist[q] = d + 1;
        queue.push(q);
      }
    }
  }
  const out = new Uint8Array(n);
  for (let p = 0; p < n; p++) out[p] = (dist[p] ?? -1) >= 0 ? 1 : 0;
  return out;
}

interface Scratch {
  people: Float64Array;
  specialists: Float64Array;
  unrest: Float64Array;
  /** Techs known by a land or sea neighbour. */
  nearby: Int32Array;
  tin: Uint8Array;
}

export function createTechSystem(ctx: PopContext): System {
  let tinMap: MapData | undefined;
  let nearTin: Uint8Array = new Uint8Array(0);
  const s: Scratch = {
    people: new Float64Array(0),
    specialists: new Float64Array(0),
    unrest: new Float64Array(0),
    nearby: new Int32Array(0),
    tin: new Uint8Array(0),
  };
  return {
    name: 'tech',
    cadence: 'monthly',
    run: (state, map) => {
      if (tinMap !== map) {
        nearTin = tinReach(ctx.content, map);
        tinMap = map;
      }
      const count = state.polities.name.length;
      if (s.people.length < count) {
        s.people = new Float64Array(count * 2);
        s.specialists = new Float64Array(count * 2);
        s.unrest = new Float64Array(count * 2);
        s.nearby = new Int32Array(count * 2);
        s.tin = new Uint8Array(count * 2);
      }
      research(ctx.content, state, map, nearTin, s);
    },
  };
}

function research(
  content: Content,
  state: SimState,
  map: MapData,
  nearTin: Uint8Array,
  s: Scratch,
): void {
  const T = content.tech;
  const pol = state.polities;
  const owners = state.provinces.ownerId;
  const pops = state.pops;
  const count = pol.name.length;
  s.people.fill(0);
  s.specialists.fill(0);
  s.unrest.fill(0);
  s.nearby.fill(0);
  s.tin.fill(0);
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
    const o = owners[pops.province[id] ?? 0] ?? NO_OWNER;
    if (o === NO_OWNER) continue;
    const size = pops.size[id] ?? 0;
    s.people[o] = (s.people[o] ?? 0) + size;
    s.unrest[o] = (s.unrest[o] ?? 0) + size * (pops.unrest[id] ?? 0);
    const job = pops.job[id];
    if (job === Job.Artisan || job === Job.Priest)
      s.specialists[o] = (s.specialists[o] ?? 0) + size;
  }
  for (let p = 0; p < owners.length; p++) {
    const o = owners[p] ?? NO_OWNER;
    if (o === NO_OWNER) continue;
    if (nearTin[p] === 1) s.tin[o] = 1;
    const province = map.provinces[p];
    if (!province) continue;
    let near = s.nearby[o] ?? 0;
    for (let i = 0; i < province.neighbours.length; i++) {
      const q = owners[province.neighbours[i] ?? 0] ?? NO_OWNER;
      if (q !== NO_OWNER && q !== o) near |= pol.techs[q] ?? 0;
    }
    for (let i = 0; i < province.seaNeighbours.length; i++) {
      const q = owners[province.seaNeighbours[i] ?? 0] ?? NO_OWNER;
      if (q !== NO_OWNER && q !== o) near |= pol.techs[q] ?? 0;
    }
    s.nearby[o] = near;
  }
  // Techs anyone has ever known (destroyed polities keep theirs), for "first in the world".
  let known = 0;
  for (let o = 0; o < count; o++) known |= pol.techs[o] ?? 0;
  for (let o = 0; o < count; o++) {
    const people = s.people[o] ?? 0;
    if (people <= 0) continue;
    const mask = pol.techs[o] ?? 0;
    const near = s.nearby[o] ?? 0;
    const group = content.cultures[pol.culture[o] ?? 0]?.group ?? -1;
    let best = -1;
    let bestCost = Infinity;
    for (let t = 0; t < T.techs.length; t++) {
      const tech = T.techs[t];
      const bit = 1 << t;
      if (!tech || (mask & bit) !== 0 || (mask & tech.requires) !== tech.requires) continue;
      if (tech.needsTin && s.tin[o] !== 1) continue;
      const adopt = (near & bit) !== 0;
      if (!adopt && tech.inventedBy.length > 0 && !tech.inventedBy.includes(group)) continue;
      const cost = adopt ? tech.cost * T.neighbourFactor : tech.cost;
      if (cost < bestCost) {
        best = t;
        bestCost = cost;
      }
    }
    // Nothing to research: points aren't saved up for later.
    if (best < 0) continue;
    const stability = 1 - (s.unrest[o] ?? 0) / people;
    const points = (T.perPerson * people + T.perSpecialist * (s.specialists[o] ?? 0)) * stability;
    const saved = (pol.research[o] ?? 0) + points;
    if (saved < bestCost) {
      pol.research[o] = saved;
      continue;
    }
    pol.research[o] = saved - bestCost;
    const bit = 1 << best;
    pol.techs[o] = mask | bit;
    if ((known & bit) === 0) {
      known |= bit;
      state.events.push({
        day: state.day,
        type: 'invention',
        province: pol.capital[o] ?? NO_OWNER,
        polity: o,
        other: best,
      });
    }
  }
}
