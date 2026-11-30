import { describe, expect, test } from 'vitest';
import type { WarParams } from '../../../src/sim/content';
import { Cause, Dim, ledgerKey, TOTAL_KEY } from '../../../src/sim/ledger';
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
import { createWarSystems } from '../../../src/sim/systems/war';
import { add, chain, people, realContent, rowMap, withPopParams } from '../helpers';

const map = rowMap(5, chain(5));
const W = realContent.pops.war;
/** Culture 0 and a culture of another group, for "foreign". */
const foreign = realContent.cultures.findIndex((c) => c.group !== realContent.cultures[0]?.group);
const kin = realContent.cultures.findIndex(
  (c, i) => i > 0 && c.group === realContent.cultures[0]?.group,
);

const withWar = (over: Partial<WarParams>) =>
  withPopParams({ war: { ...W, yearlyChance: 1, ...over } });

/** Polity `owner` of `culture` holding `provinces`, each with 10,000 people and `warriors`. */
function polity(s: SimState, culture: number, provinces: number[], warriors: number): number {
  const id = addPolity(s.polities, {
    name: `P${String(s.polities.name.length)}`,
    kind: PolityKind.Chiefdom,
    culture,
    religion: 0,
    capital: provinces[0] ?? 0,
  });
  for (const p of provinces) {
    s.provinces.ownerId[p] = id;
    add(s, { province: p, culture, size: 10_000 });
    if (warriors > 0) add(s, { province: p, culture, job: Job.Warrior, size: warriors });
  }
  return id;
}

function systems(content = withWar({})) {
  const ctx = createPopContext(content);
  return { ctx, ...createWarSystems(ctx) };
}

describe('war: declaring (D32)', () => {
  test('a much stronger neighbour attacks; a weaker or equal one does not', () => {
    const s = createState(map, 1);
    const a = polity(s, 0, [0, 1], 500);
    const b = polity(s, foreign, [2], 100);
    systems().declare.run(s, map);
    expect(s.wars).toEqual([
      expect.objectContaining({ attacker: a, defender: b, captures: 0, startDay: 0 }),
    ]);
    expect(s.events).toEqual([{ day: 0, type: 'war', province: NO_OWNER, polity: a, other: b }]);

    const even = createState(map, 1);
    polity(even, 0, [0, 1], 75); // 150 vs 100: below minRatio
    polity(even, foreign, [2], 100);
    systems().declare.run(even, map);
    expect(even.wars).toEqual([]);
  });

  test('only neighbours are attacked, one war at a time per polity', () => {
    const s = createState(map, 1);
    const a = polity(s, 0, [1], 1000);
    polity(s, foreign, [0], 10);
    polity(s, foreign, [2], 10);
    polity(s, foreign, [4], 0); // not adjacent to a
    systems().declare.run(s, map);
    expect(s.wars).toHaveLength(1);
    expect(s.wars[0]?.attacker).toBe(a);
    expect(s.wars[0]?.defender).toBe(1); // tie in score → lower id
  });

  test('kin are attacked less: a foreign target beats a weaker kin one', () => {
    const s = createState(map, 1);
    polity(s, 0, [1], 1000);
    const kinTarget = polity(s, kin, [0], 100); // ratio 10 × sameGroupBias
    const foreignTarget = polity(s, foreign, [2], 200); // ratio 5 × 1
    systems(withWar({ sameGroupBias: 0.3 })).declare.run(s, map);
    expect(s.wars[0]?.defender).toBe(foreignTarget);
    expect(s.wars[0]?.defender).not.toBe(kinTarget);
  });
});

describe('war: fighting (D32)', () => {
  /** a (culture 0) at war with b (foreign) holding provinces 2 and 3; b has no warriors. */
  function atWar(bProvinces = [2, 3]) {
    const s = createState(map, 1);
    const a = polity(s, 0, [0, 1], 1000);
    const b = polity(s, foreign, bProvinces, 0);
    s.wars.push({
      attacker: a,
      defender: b,
      startDay: 0,
      captures: 0,
      attackerWarriors: 2000,
      defenderWarriors: 0,
    });
    return { s, a, b };
  }

  test('an undefended border province is captured: sack, enslavement, unrest; books balance', () => {
    const { s, a, b } = atWar();
    const before = people(s);
    const { ctx, fight } = systems();
    fight.run(s, map);
    expect(s.provinces.ownerId[2]).toBe(a);
    expect(s.provinces.ownerId[3]).toBe(b);
    expect(s.polities.capital[b]).toBe(3);
    expect(s.wars[0]?.captures).toBe(1);
    expect(s.events).toContainEqual({ day: 0, type: 'capture', province: 2, polity: a, other: b });
    const total = ctx.ledger.provinces[2]?.get(TOTAL_KEY)?.current;
    // Sack: sackDeaths of the 10,000 people; the attacker's warriors die at the front.
    expect(total?.[Cause.War]).toBeCloseTo(-10_000 * W.sackDeaths, 6);
    let dead = 0;
    for (const m of ctx.ledger.provinces) dead += m.get(TOTAL_KEY)?.current[Cause.War] ?? 0;
    expect(people(s) - before).toBeCloseTo(dead, 6);
    // Enslaved in place: a job change with no change in people.
    const slaves = ctx.ledger.provinces[2]?.get(ledgerKey(Dim.Job, Job.Slave))?.current;
    expect(slaves?.[Cause.Enslaved]).toBeCloseTo(10_000 * (1 - W.sackDeaths) * W.enslaved, 6);
    expect(total?.[Cause.Enslaved] ?? 0).toBe(0);
    for (const id of s.pops.byProvince[2] ?? [])
      expect(s.pops.unrest[id]).toBeCloseTo(W.conquestUnrest);
  });

  test('a captured province loses captureLoss irrigation levels (D30)', () => {
    const { s, a } = atWar();
    s.provinces.irrigation[2] = 3;
    s.provinces.monuments[2] = 2;
    systems().fight.run(s, map);
    expect(s.provinces.ownerId[2]).toBe(a);
    expect(s.provinces.irrigation[2]).toBe(3 - realContent.pops.building.captureLoss);
    expect(s.provinces.monuments[2]).toBe(2);
  });

  test('a strong garrison usually holds; both sides lose warriors', () => {
    let held = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = createState(map, seed);
      const a = polity(s, 0, [0, 1], 100);
      const b = polity(s, foreign, [2, 3], 2000);
      s.wars.push({
        attacker: a,
        defender: b,
        startDay: 0,
        captures: 0,
        attackerWarriors: 200,
        defenderWarriors: 4000,
      });
      const before = people(s, (id) => s.pops.job[id] === Job.Warrior);
      systems().fight.run(s, map);
      if (s.provinces.ownerId[2] === b) held++;
      expect(people(s, (id) => s.pops.job[id] === Job.Warrior)).toBeLessThan(before);
    }
    expect(held).toBeGreaterThan(15);
  });

  test('taking the last province destroys the defender and ends the war', () => {
    const { s, a, b } = atWar([2]);
    systems().fight.run(s, map);
    expect(s.provinces.ownerId.includes(b)).toBe(false);
    expect(s.wars).toEqual([]);
    expect(s.events.at(-1)).toEqual({
      day: 0,
      type: 'destroyed',
      province: 2,
      polity: b,
      other: a,
    });
  });

  test('peace after maxCaptures, after maxYears, or on exhaustion', () => {
    const ends = (edit: (s: SimState) => void, over: Partial<WarParams> = {}) => {
      const { s } = atWar([2, 3, 4]);
      edit(s);
      systems(withWar(over)).fight.run(s, map);
      return s.wars.length === 0 && s.events.at(-1)?.type === 'peace';
    };
    expect(ends(() => {})).toBe(false);
    expect(ends(() => {}, { maxCaptures: 1 })).toBe(true);
    expect(ends((s) => (s.day = W.maxYears * 365))).toBe(true);
    expect(ends((s) => (s.wars[0] ? (s.wars[0].attackerWarriors = 1e6) : 0))).toBe(true);
  });

  test('deterministic: same seed → same outcome', () => {
    const run = () => {
      const s = createState(map, 9);
      const a = polity(s, 0, [0, 1], 300);
      const b = polity(s, foreign, [2, 3], 200);
      s.wars.push({
        attacker: a,
        defender: b,
        startDay: 0,
        captures: 0,
        attackerWarriors: 600,
        defenderWarriors: 400,
      });
      const { fight } = systems();
      for (let m = 0; m < 12; m++) fight.run(s, map);
      return hashState(s);
    };
    expect(run()).toBe(run());
  });
});
