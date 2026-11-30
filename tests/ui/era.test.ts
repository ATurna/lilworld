import { describe, expect, test } from 'vitest';
import { addPolity, createState, PolityKind } from '../../src/sim/state';
import { topNations } from '../../src/ui/era';
import { add, rowMap } from '../sim/helpers';

describe('era summary nations (D36)', () => {
  const map = rowMap(5, []);
  const s = createState(map, 1);
  const polity = (name: string, capital: number): number =>
    addPolity(s.polities, { name, kind: PolityKind.CityState, culture: 0, religion: 0, capital });
  const uruk = polity('Uruk', 0);
  const kish = polity('Kish', 2);
  const ur = polity('Ur', 3);
  polity('Lost', 4); // destroyed: owns nothing
  s.provinces.ownerId[0] = uruk;
  s.provinces.ownerId[1] = uruk;
  s.provinces.ownerId[2] = kish;
  s.provinces.ownerId[3] = ur;
  add(s, { province: 0, size: 100 });
  add(s, { province: 1, culture: 1, size: 50 });
  add(s, { province: 2, size: 150 });
  add(s, { province: 3, size: 150 });
  add(s, { province: 4, size: 1000 }); // unowned land counts for no one

  test('ranks nations that own land by people, ties by id', () => {
    expect(topNations(s).map((n) => [n.name, n.people, n.provinces, n.capital])).toEqual([
      ['Uruk', 150, 2, 0],
      ['Kish', 150, 1, 2],
      ['Ur', 150, 1, 3],
    ]);
  });

  test('keeps only the first n', () => {
    expect(topNations(s, 2).map((n) => n.name)).toEqual(['Uruk', 'Kish']);
  });
});
