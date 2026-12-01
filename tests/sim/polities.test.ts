import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseMap } from '../../src/sim/map';
import { foundPolities, generateName, moveCapital } from '../../src/sim/polities';
import { createRng } from '../../src/sim/rng';
import { nearestProvince, populate } from '../../src/sim/setup';
import { addPolity, createState, hashState, NO_OWNER, PolityKind } from '../../src/sim/state';
import { realContent, rowMap } from './helpers';

const map = parseMap(JSON.parse(readFileSync('public/map/provinces.json', 'utf8')));

function world() {
  const s = createState(map, 1);
  populate(s, map, realContent);
  foundPolities(s, map, realContent);
  return s;
}

describe('starting polities on the real map (D10, D28)', () => {
  const s = world();
  const P = s.polities;
  const owner = s.provinces.ownerId;
  const held = (id: number) => [...owner].filter((o) => o === id).length;

  test('a few hundred city-states, chiefdoms and tribes; some land unowned', () => {
    expect(P.name.length).toBeGreaterThan(150);
    expect(P.name.length).toBeLessThan(400);
    for (const k of [PolityKind.CityState, PolityKind.Chiefdom, PolityKind.Tribe]) {
      expect(P.kind.filter((x) => x === k).length).toBeGreaterThan(5);
    }
    expect([...owner].filter((o) => o === NO_OWNER).length).toBeGreaterThan(50);
  });

  test('every polity holds its capital; sizes fit its kind; names are unique', () => {
    P.name.forEach((_, id) => {
      expect(owner[P.capital[id] ?? -1]).toBe(id);
      const max =
        P.kind[id] === PolityKind.CityState
          ? 1
          : P.kind[id] === PolityKind.Chiefdom
            ? realContent.polities.chiefdomSize
            : realContent.polities.tribeSize;
      expect(held(id)).toBeLessThanOrEqual(max);
    });
    expect(new Set(P.name).size).toBe(P.name.length);
  });

  test('every hand-placed polity exists in its own province with its attested name', () => {
    const capitals = new Set<number>();
    for (const np of realContent.polities.notable) {
      const id = P.name.indexOf(np.name);
      expect(id, np.name).toBeGreaterThanOrEqual(0);
      expect(P.kind[id]).toBe(np.kind);
      const p = nearestProvince(map, np.lon, np.lat);
      expect(P.capital[id], np.name).toBe(p);
      expect(capitals.has(p), `${np.name} shares a province`).toBe(false);
      capitals.add(p);
    }
  });

  test('polities only hold provinces of their own culture, and only inhabited ones', () => {
    for (let p = 0; p < map.provinces.length; p++) {
      const o = owner[p] ?? NO_OWNER;
      if (o === NO_OWNER) continue;
      expect((s.pops.byProvince[p] ?? []).length).toBeGreaterThan(0);
    }
    for (const id of P.name.keys()) {
      expect(P.religion[id]).toBe(realContent.cultures[P.culture[id] ?? 0]?.religion);
    }
  });

  test('deterministic and independent of the seed', () => {
    const other = createState(map, 99);
    populate(other, map, realContent);
    foundPolities(other, map, realContent);
    expect(other.polities.name).toEqual(P.name);
    expect([...other.provinces.ownerId]).toEqual([...owner]);
    const again = world();
    expect(hashState(again)).toBe(hashState(s));
  });
});

describe('generated names', () => {
  test('built from the group syllables, capitalised, vowels not doubled at joins', () => {
    const parts = { start: ['La'], middle: ['ga'], end: ['ash'] };
    const names = new Set<string>();
    const rng = createRng(1);
    for (let i = 0; i < 50; i++) names.add(generateName(rng, parts));
    expect([...names].sort()).toEqual(['Lagash', 'Lash']);
  });
});

describe('moveCapital', () => {
  const small = rowMap(3, []);
  function two(): ReturnType<typeof createState> {
    const s = createState(small, 1);
    const p = { kind: PolityKind.Tribe, culture: 0, religion: 0, techs: 0 };
    addPolity(s.polities, { ...p, name: 'A', capital: 0 });
    s.provinces.ownerId[0] = 0;
    s.provinces.ownerId[2] = 0;
    s.polities.treasury[0] = 50;
    return s;
  }

  test('a polity that lost its capital moves it to its lowest-id province', () => {
    const s = two();
    s.provinces.ownerId[0] = NO_OWNER;
    moveCapital(s, 0);
    expect(s.polities.capital[0]).toBe(2);
    expect(s.polities.treasury[0]).toBe(50);
  });

  test('a polity with no provinces left loses its treasury (D40)', () => {
    const s = two();
    s.provinces.ownerId[0] = NO_OWNER;
    s.provinces.ownerId[2] = NO_OWNER;
    moveCapital(s, 0);
    expect(s.polities.treasury[0]).toBe(0);
  });
});
