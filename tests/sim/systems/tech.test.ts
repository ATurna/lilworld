import { describe, expect, test } from 'vitest';
import { TechBonus, type Content, type Tech, type TechParams } from '../../../src/sim/content';
import {
  addPolity,
  createState,
  hashState,
  Job,
  PolityKind,
  type SimState,
} from '../../../src/sim/state';
import { computeEconomy } from '../../../src/sim/systems/economy';
import { createPopContext, UNREST_PARTS, UnrestPart } from '../../../src/sim/systems/context';
import { createTechSystem, techBonus, tinReach } from '../../../src/sim/systems/tech';
import { createUnrestSystem } from '../../../src/sim/systems/unrest';
import { createWarSystems } from '../../../src/sim/systems/war';
import { add, chain, realContent, rowMap } from '../helpers';

const group0 = realContent.cultures[0]?.group ?? 0;
const foreign = realContent.cultures.findIndex((c) => c.group !== group0);

const tech = (key: string, over: Partial<Tech> = {}): Tech => ({
  key,
  name: key,
  start: false,
  requires: 0,
  cost: 10_000,
  inventedBy: [],
  needsTin: false,
  bonus: [0, 0, 0, 0, 0],
  ...over,
});

/** Ids: 0 basics (start), 1 wheel, 2 cart (needs wheel), 3 horses (group 0 only), 4 tin. */
const TECHS: Tech[] = [
  tech('basics', { start: true, cost: 0 }),
  tech('wheel', { bonus: [0.1, 0.2, 0.3, 0.4, 0.05] }),
  tech('cart', { requires: 1 << 1, cost: 20_000 }),
  tech('horses', { inventedBy: [group0], cost: 30_000 }),
  tech('tin', { needsTin: true, cost: 40_000 }),
];

function content(over: Partial<TechParams> = {}): Content {
  return {
    ...realContent,
    tech: {
      techs: TECHS,
      startMask: 1,
      perPerson: 1,
      perSpecialist: 0,
      neighbourFactor: 0.1,
      tinHops: 1,
      irrigationTech: 1,
      monumentTech: 2,
      // Province 0 of a rowMap (lon 0, lat 0).
      tinSites: [{ name: 'Tin', lon: 0, lat: 0 }],
      ...over,
    },
  };
}

/** One polity per province with `people` people of `culture`. */
function world(n: number, people: number, culture = 0): SimState {
  const s = createState(rowMap(n, chain(n)), 1);
  for (let p = 0; p < n; p++) {
    const id = addPolity(s.polities, {
      name: `P${String(p)}`,
      kind: PolityKind.Chiefdom,
      culture,
      religion: 0,
      capital: p,
      techs: 1,
    });
    s.provinces.ownerId[p] = id;
    add(s, { province: p, culture, size: people });
  }
  return s;
}

const has = (s: SimState, polity: number, t: number): boolean =>
  ((s.polities.techs[polity] ?? 0) & (1 << t)) !== 0;

function months(s: SimState, n: number, c = content()): void {
  const sys = createTechSystem(createPopContext(c));
  const map = rowMap(s.provinces.ownerId.length, chain(s.provinces.ownerId.length));
  for (let i = 0; i < n; i++) {
    sys.run(s, map);
    s.day += 30;
  }
}

describe('tech: research (D34)', () => {
  test('saves points and learns the cheapest tech when they reach its cost', () => {
    const s = world(1, 1000);
    months(s, 9);
    expect(has(s, 0, 1)).toBe(false);
    expect(s.polities.research[0]).toBe(9000);
    months(s, 1);
    expect(has(s, 0, 1)).toBe(true);
    expect(s.polities.research[0]).toBe(0);
    expect(s.events).toEqual([{ day: 270, type: 'invention', province: 0, polity: 0, other: 1 }]);
  });

  test('prerequisites come first; one tech a month', () => {
    const s = world(1, 30_000);
    months(s, 1);
    // 30,000 points: wheel (10,000) only, the rest saved; cart now open.
    expect(s.polities.techs[0]).toBe(0b11);
    expect(s.polities.research[0]).toBe(20_000);
  });

  test('unrest slows research', () => {
    const s = world(1, 1000);
    for (let id = 0; id < s.pops.length; id++) s.pops.unrest[id] = 0.5;
    months(s, 1);
    expect(s.polities.research[0]).toBe(500);
  });

  test('specialists count extra', () => {
    const s = world(1, 1000);
    add(s, { province: 0, job: Job.Artisan, size: 100 });
    add(s, { province: 0, job: Job.Priest, size: 100 });
    months(s, 1, content({ perPerson: 0, perSpecialist: 2 }));
    expect(s.polities.research[0]).toBe(400);
  });

  test('a neighbour that knows a tech makes it cheaper, and adopting is not an invention', () => {
    const s = world(2, 1000);
    s.polities.techs[0] = 0b11;
    months(s, 1);
    // Wheel costs 10,000 × 0.1 for polity 1.
    expect(has(s, 1, 1)).toBe(true);
    expect(s.events).toEqual([]);
  });

  test('inventedBy: other groups only adopt it from a neighbour', () => {
    const s = world(2, 10_000, foreign);
    s.polities.techs[0] = 0b1111;
    s.polities.techs[1] = 0b0111;
    s.provinces.ownerId[0] = -1;
    months(s, 12);
    // Polity 1 alone: a foreign group can't invent horses.
    expect(has(s, 1, 3)).toBe(false);
    s.provinces.ownerId[0] = 0;
    months(s, 1);
    expect(has(s, 1, 3)).toBe(true);
  });

  test('needsTin: only within tinHops of a tin site', () => {
    expect(Array.from(tinReach(content(), rowMap(4, chain(4))))).toEqual([1, 1, 0, 0]);
    const s = world(3, 100_000);
    for (let i = 0; i < 3; i++) s.polities.techs[i] = 0b1111;
    months(s, 1);
    expect([has(s, 0, 4), has(s, 1, 4), has(s, 2, 4)]).toEqual([true, true, false]);
  });

  test('techs spread outward from where they appear', () => {
    // A big inventor at one end of a chain of small polities.
    const s = world(8, 500);
    s.pops.size[0] = 10_000;
    const learned: number[] = Array.from({ length: 8 }, () => -1);
    const c = content();
    const sys = createTechSystem(createPopContext(c));
    const map = rowMap(8, chain(8));
    for (let m = 0; m < 240; m++) {
      sys.run(s, map);
      for (let p = 0; p < 8; p++) if (learned[p] === -1 && has(s, p, 1)) learned[p] = m;
    }
    expect(learned.every((m) => m >= 0)).toBe(true);
    for (let p = 1; p < 8; p++) expect(learned[p]).toBeGreaterThan(learned[p - 1] ?? 0);
    expect(s.events.filter((e) => e.type === 'invention' && e.other === 1)).toEqual([
      expect.objectContaining({ polity: 0 }),
    ]);
  });

  test('deterministic', () => {
    const run = (): number => {
      const s = world(6, 3000);
      s.pops.size[2] = 20_000;
      months(s, 60);
      return hashState(s);
    };
    expect(run()).toBe(run());
  });
});

describe('tech: bonuses (D34)', () => {
  test('techBonus sums over the mask', () => {
    expect(techBonus(TECHS, 0b11, TechBonus.Goods)).toBeCloseTo(0.2);
    expect(techBonus(TECHS, 0b01, TechBonus.Goods)).toBe(0);
  });

  test('food and goods output and tax rise with the owner bonus', () => {
    const run = (mask: number) => {
      const s = world(1, 1000);
      add(s, { province: 0, job: Job.Artisan, size: 100 });
      s.polities.techs[0] = mask;
      const ctx = createPopContext(content());
      computeEconomy(ctx, s, rowMap(1, []));
      return ctx;
    };
    const base = run(1);
    const better = run(0b11);
    expect(better.foodRatio[0] ?? 0).toBeGreaterThan(base.foodRatio[0] ?? 0);
    expect(better.goodsRatio[0] ?? 0).toBeGreaterThan(base.goodsRatio[0] ?? 0);
    expect(better.tax[0] ?? 0).toBeGreaterThan(base.tax[0] ?? 0);
  });

  test('the warrior bonus counts as strength in war', () => {
    const declares = (mask: number): boolean => {
      const s = world(2, 1000);
      s.polities.culture[1] = foreign;
      add(s, { province: 0, job: Job.Warrior, size: 100 });
      add(s, { province: 1, job: Job.Warrior, size: 100 });
      s.polities.techs[0] = mask;
      const c = content();
      const war = { ...c.pops.war, minRatio: 1.2, yearlyChance: 1 };
      createWarSystems(createPopContext({ ...c, pops: { ...c.pops, war } })).declare.run(
        s,
        rowMap(2, chain(2)),
      );
      return s.wars.length === 1;
    };
    // Equal warriors; the wheel's +30% makes the ratio 1.3.
    expect(declares(1)).toBe(false);
    expect(declares(0b11)).toBe(true);
  });

  test('techs calm unrest, shown as their own part', () => {
    const s = world(1, 1000, foreign);
    s.polities.culture[0] = 0;
    s.polities.techs[0] = 0b11;
    const c = content();
    const ctx = createPopContext(c);
    computeEconomy(ctx, s, rowMap(1, []));
    createUnrestSystem(ctx).run(s, rowMap(1, []));
    expect(ctx.unrestParts[UnrestPart.Tech]).toBeCloseTo(-0.05);
    expect(ctx.unrestParts.length).toBe(UNREST_PARTS);
  });
});
