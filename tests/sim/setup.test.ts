import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { loadContent, type Content, type Culture } from '../../src/sim/content';
import { parseMap, type MapData } from '../../src/sim/map';
import {
  nearestProvince,
  NO_CULTURE,
  placeCultures,
  populate,
  startingPeople,
} from '../../src/sim/setup';
import { createState, hashState, Job } from '../../src/sim/state';

const real = loadContent();

/** Provinces in a row along the equator, 1° apart; `links` are land borders (both ways). */
function rowMap(
  count: number,
  links: [number, number][],
  sea: [number, number][] = [],
  terrain: Record<number, { desert?: number; mountain?: number; riverKm?: number }> = {},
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
      areaKm2: 10_000,
      lon: id,
      lat: 0,
      desert: terrain[id]?.desert ?? 0,
      mountain: terrain[id]?.mountain ?? 0,
      riverKm: terrain[id]?.riverKm ?? 0,
      neighbours,
      seaNeighbours: seaN[id] ?? [],
    })),
  });
}

/** Real lifestyles and parameters, with test cultures anchored at the given longitudes. */
function withCultures(anchorLons: number[][], start: Partial<Content['start']> = {}): Content {
  const base = real.cultures[0] as Culture;
  return {
    ...real,
    cultures: anchorLons.map((lons, i) => ({
      ...base,
      key: `c${String(i)}`,
      religion: i,
      anchors: lons.map((lon) => [lon, 0] as const),
    })),
    start: { ...real.start, ...start },
  };
}

const chain = (n: number): [number, number][] =>
  Array.from({ length: n - 1 }, (_, i) => [i, i + 1] as [number, number]);

describe('placeCultures', () => {
  test('cultures spread from their anchors; the runner-up is a minority near the border', () => {
    const map = rowMap(7, chain(7));
    const p = placeCultures(map, withCultures([[0], [6]], { minorityKm: 300 }));
    expect([...p.main]).toEqual([0, 0, 0, 0, 1, 1, 1]);
    // Province 3 is equidistant: tie goes to the lower id, with the maximum minority share.
    expect(p.minority[3]).toBe(1);
    expect(p.minorityShare[3]).toBeCloseTo(real.start.maxMinorityShare);
    // One province off-centre the gap is ~222 km → smaller share; further away (~444+ km) → none.
    expect(p.minority[2]).toBe(1);
    expect(p.minorityShare[2]).toBeLessThan(p.minorityShare[3] ?? 0);
    expect(p.minority[0]).toBe(NO_CULTURE);
    expect(p.minorityShare[0]).toBe(0);
  });

  test('desert and mountains slow the spread', () => {
    const open = placeCultures(rowMap(7, chain(7)), withCultures([[0], [6]]));
    const dry = placeCultures(
      rowMap(7, chain(7), [], { 1: { desert: 1 }, 2: { mountain: 1 } }),
      withCultures([[0], [6]]),
    );
    const count = (main: Int32Array, c: number) => [...main].filter((x) => x === c).length;
    expect(count(dry.main, 0)).toBeLessThan(count(open.main, 0));
  });

  test('sea crossings cost more than land', () => {
    // 0–1–2 by land and 2–3 by sea; culture 0 at 0, culture 1 at 4 (land link 3–4).
    const map = rowMap(
      5,
      [
        [0, 1],
        [1, 2],
        [3, 4],
      ],
      [[2, 3]],
    );
    const p = placeCultures(map, withCultures([[0], [4]], { minorityKm: 0 }));
    expect([...p.main]).toEqual([0, 0, 0, 1, 1]);
  });

  test('unreachable provinces stay empty', () => {
    const map = rowMap(3, [[0, 1]]);
    const p = placeCultures(map, withCultures([[0]]));
    expect(p.main[2]).toBe(NO_CULTURE);
  });
});

describe('startingPeople', () => {
  const farming = real.start.lifestyles.findIndex((l) => l.key === 'farming');
  const l = real.start.lifestyles[farming];
  const s = real.start;

  test('open land, desert, mountains and rivers', () => {
    const map = rowMap(4, [], [], {
      1: { desert: 1 },
      2: { mountain: 0.5 },
      3: { desert: 1, riverKm: 100 },
    });
    const people = map.provinces.map((p) => startingPeople(p, real, farming));
    const open = 10_000 * (l?.density ?? 0);
    expect(people[0]).toBeCloseTo(open);
    expect(people[1]).toBeCloseTo(open * s.desertDensity);
    expect(people[2]).toBeCloseTo(open * (1 - 0.5 * (1 - s.mountainDensity)));
    expect(people[3]).toBeCloseTo(open * s.desertDensity + 100 * (l?.riverPerKm ?? 0));
  });
});

describe('populate', () => {
  test('one pop per (culture, job) with the lifestyle mix and the culture religion', () => {
    const map = rowMap(1, []);
    const content = withCultures([[0]]);
    const state = createState(map, 1);
    populate(state, map, content);
    const culture = content.cultures[0] as Culture;
    const jobs = real.start.lifestyles[culture.lifestyle]?.jobs ?? [];
    const province = map.provinces[0];
    if (!province) throw new Error('no province');
    const people = startingPeople(province, content, culture.lifestyle);
    expect(state.pops.length).toBe(jobs.filter((share) => Math.round(people * share) >= 1).length);
    for (let i = 0; i < state.pops.length; i++) {
      const job = state.pops.job[i] as Job;
      expect(state.pops.culture[i]).toBe(0);
      expect(state.pops.religion[i]).toBe(culture.religion);
      expect(state.pops.size[i]).toBe(Math.round(people * (jobs[job] ?? 0)));
    }
  });
});

describe('starting world on the real map (D21)', () => {
  const map = parseMap(JSON.parse(readFileSync('public/map/provinces.json', 'utf8')));
  const placement = placeCultures(map, real);

  test('anchors of different cultures never share a province', () => {
    const owner = new Map<number, number>();
    real.cultures.forEach((c, id) => {
      for (const [lon, lat] of c.anchors) {
        const p = nearestProvince(map, lon, lat);
        expect(owner.get(p) ?? id, `${c.key} anchor in ${map.provinces[p]?.name ?? '?'}`).toBe(id);
        owner.set(p, id);
      }
    });
  });

  test('every culture holds land; only isolated islands are empty', () => {
    const held = new Set(placement.main);
    real.cultures.forEach((c, id) => {
      expect(held.has(id), c.key).toBe(true);
    });
    const empty = map.provinces.filter((p) => placement.main[p.id] === NO_CULTURE);
    expect(empty.every((p) => p.neighbours.length === 0)).toBe(true);
  });

  test('total population is believable for 3500 BCE and the setup is deterministic', () => {
    const a = createState(map, 1);
    populate(a, map, real);
    let total = 0;
    for (let i = 0; i < a.pops.length; i++) total += a.pops.size[i] ?? 0;
    expect(total).toBeGreaterThan(5e6);
    expect(total).toBeLessThan(12e6);
    const b = createState(map, 1);
    populate(b, map, real);
    expect(hashState(b)).toBe(hashState(a));
  });
});
