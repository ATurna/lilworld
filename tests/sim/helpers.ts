/** Shared test fixtures. */
import { loadContent, type Content, type PopParams } from '../../src/sim/content';
import { parseMap, type MapData } from '../../src/sim/map';
import { addPop, Job, type NewPop, type SimState } from '../../src/sim/state';

export const realContent = loadContent();

export interface TerrainOverride {
  desert?: number;
  mountain?: number;
  steppe?: number;
  riverKm?: number;
  areaKm2?: number;
}

/** Provinces in a row along the equator, 1° apart; `links` are land borders (both ways). */
export function rowMap(
  count: number,
  links: [number, number][],
  sea: [number, number][] = [],
  terrain: Record<number, TerrainOverride> = {},
): MapData {
  const land = Array.from({ length: count }, () => [] as number[]);
  const seaN = Array.from({ length: count }, () => [] as number[]);
  for (const [a, b] of links) {
    land[a]?.push(b);
    land[b]?.push(a);
  }
  for (const [a, b] of sea) {
    seaN[a]?.push(b);
    seaN[b]?.push(a);
  }
  return parseMap({
    provinces: land.map((neighbours, id) => ({
      id,
      name: `P${String(id)}`,
      country: 'A',
      areaKm2: terrain[id]?.areaKm2 ?? 10_000,
      lon: id,
      lat: 0,
      desert: terrain[id]?.desert ?? 0,
      mountain: terrain[id]?.mountain ?? 0,
      steppe: terrain[id]?.steppe ?? 0,
      riverKm: terrain[id]?.riverKm ?? 0,
      neighbours,
      seaNeighbours: seaN[id] ?? [],
    })),
  });
}

/** Land links 0–1, 1–2, … */
export const chain = (n: number): [number, number][] =>
  Array.from({ length: n - 1 }, (_, i) => [i, i + 1] as [number, number]);

/** Real content with some pop parameters replaced. */
export function withPopParams(over: Partial<PopParams>): Content {
  return { ...realContent, pops: { ...realContent.pops, ...over } };
}

export function pop(over: Partial<NewPop> = {}): NewPop {
  return {
    province: 0,
    culture: 0,
    religion: 0,
    job: Job.Farmer,
    size: 1000,
    wealth: 0,
    needsMet: 1,
    unrest: 0,
    ...over,
  };
}

export function add(state: SimState, over: Partial<NewPop> = {}): number {
  return addPop(state.pops, pop(over));
}

/** Total people, optionally only pops matching `where`. */
export function people(state: SimState, where: (id: number) => boolean = () => true): number {
  let total = 0;
  for (let id = 0; id < state.pops.length; id++) {
    if (state.pops.alive[id] === 1 && where(id)) total += state.pops.size[id] ?? 0;
  }
  return total;
}
