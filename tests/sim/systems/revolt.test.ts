import { describe, expect, test } from 'vitest';
import { Cause, TOTAL_KEY } from '../../../src/sim/ledger';
import {
  addPolity,
  createState,
  hashState,
  Job,
  NO_OWNER,
  PolityKind,
  type SimState,
} from '../../../src/sim/state';
import { createPopContext } from '../../../src/sim/systems/context';
import { createRevoltSystem } from '../../../src/sim/systems/revolt';
import { add, people, realContent, rowMap, withPopParams } from '../helpers';

const map = rowMap(3, []);

/** Polity 0 (culture 0) owns provinces 0 and 1 (capital 1); province 0 is restless. */
function restless(seed: number, unrest = 0.6, warriors = 0): SimState {
  const s = createState(map, seed);
  addPolity(s.polities, {
    name: 'Uruk',
    kind: PolityKind.CityState,
    culture: 0,
    religion: 0,
    capital: 0,
  });
  s.provinces.ownerId[0] = 0;
  s.provinces.ownerId[1] = 0;
  add(s, { culture: 3, religion: 2, size: 900, unrest });
  add(s, { culture: 0, religion: 0, size: 100, unrest: unrest / 2 });
  if (warriors > 0) add(s, { job: Job.Warrior, size: warriors, unrest });
  add(s, { province: 1, size: 1000 });
  return s;
}

function revolt(s: SimState, content = realContent) {
  const ctx = createPopContext(content);
  createRevoltSystem(ctx).run(s, map);
  return ctx;
}

const always = withPopParams({ revoltMonthly: 1 });

describe('revolts (D31)', () => {
  test('nothing happens below the threshold', () => {
    const s = restless(1, realContent.pops.revoltThreshold * 0.9);
    revolt(s, always);
    expect(s.events).toEqual([]);
  });

  test('rebels without opposing warriors win: new polity of their culture takes the province', () => {
    const s = restless(1);
    s.polities.techs[0] = 0b1011;
    revolt(s, always);
    const rebels = s.provinces.ownerId[0] ?? NO_OWNER;
    expect(rebels).toBe(1);
    // The rebels keep what they knew (D34).
    expect(s.polities.techs[rebels]).toBe(0b1011);
    expect(s.polities.culture[rebels]).toBe(3);
    expect(s.polities.religion[rebels]).toBe(2);
    expect(s.polities.capital[rebels]).toBe(0);
    expect(s.polities.name[rebels]).not.toBe('Uruk');
    expect(s.polities.capital[0]).toBe(1);
    expect(s.events).toEqual([{ day: 0, type: 'revolt', province: 0, polity: 0, other: rebels }]);
    for (const id of s.pops.byProvince[0] ?? []) expect(s.pops.unrest[id]).toBe(0);
  });

  test('a strong garrison usually crushes it: rebels die, unrest falls, the books balance', () => {
    let crushed = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = restless(seed, 0.6, 2000);
      const before = people(s);
      const ctx = revolt(s, always);
      if ((s.provinces.ownerId[0] ?? NO_OWNER) !== 0) continue;
      crushed++;
      expect(s.events[0]?.other).toBe(NO_OWNER);
      const lost = before - people(s);
      expect(lost).toBeGreaterThan(0);
      const recorded = ctx.ledger.provinces[0]?.get(TOTAL_KEY)?.current[Cause.Revolt] ?? 0;
      expect(recorded).toBeCloseTo(-lost, 6);
      const warrior = (s.pops.byProvince[0] ?? []).find((id) => s.pops.job[id] === Job.Warrior);
      expect(s.pops.size[warrior ?? -1]).toBe(2000);
      expect(s.pops.unrest[warrior ?? -1]).toBeCloseTo(0.6 * realContent.pops.revoltCrushedUnrest);
    }
    // Rebels 0.6 × 900 + 0.3 × 100 = 570 vs 2000 × warriorStrength.
    expect(crushed).toBeGreaterThan(15);
  });

  test('deterministic: same seed → same outcome', () => {
    const a = restless(5, 0.6, 50);
    const b = restless(5, 0.6, 50);
    revolt(a, always);
    revolt(b, always);
    expect(hashState(a)).toBe(hashState(b));
  });

  test('unowned land never revolts', () => {
    const s = restless(1);
    s.provinces.ownerId[0] = NO_OWNER;
    revolt(s, always);
    expect(s.events).toEqual([]);
  });
});
