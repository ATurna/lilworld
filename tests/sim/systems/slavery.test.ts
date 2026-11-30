import { describe, expect, test } from 'vitest';
import type { Content, SlaveryParams } from '../../../src/sim/content';
import { Cause, Dim, ledgerKey } from '../../../src/sim/ledger';
import {
  addPolity,
  createState,
  hashState,
  Job,
  NO_OWNER,
  PolityKind,
  type SimState,
} from '../../../src/sim/state';
import { createChronicleSystem } from '../../../src/sim/systems/chronicle';
import {
  createPopContext,
  JOB_COUNT,
  UNREST_PARTS,
  UnrestPart,
} from '../../../src/sim/systems/context';
import { computeEconomy } from '../../../src/sim/systems/economy';
import { createRevoltSystem } from '../../../src/sim/systems/revolt';
import { createSlaverySystem } from '../../../src/sim/systems/slavery';
import { createUnrestSystem } from '../../../src/sim/systems/unrest';
import { createWarSystems } from '../../../src/sim/systems/war';
import { add, chain, people, realContent, rowMap, withPopParams } from '../helpers';

const P = realContent.pops;
const S = P.slavery;
const foreign = realContent.cultures.findIndex((c) => c.group !== realContent.cultures[0]?.group);
const at = (arr: Float64Array, p: number, job: number) => arr[p * JOB_COUNT + job] ?? NaN;
const slaves = (s: SimState, p: number) =>
  people(s, (id) => s.pops.job[id] === Job.Slave && s.pops.province[id] === p);

/** Real content with only the named slavery mechanics switched on. */
const only = (over: Partial<SlaveryParams>): Content =>
  withPopParams({
    slavery: { ...S, debtMonthly: 0, tradeMonthly: 0, manumissionMonthly: 0, ...over },
  });

function owner(s: SimState, provinces: number[], culture = 0, treasury = 0): number {
  const id = addPolity(s.polities, {
    name: `P${String(s.polities.name.length)}`,
    kind: PolityKind.Chiefdom,
    culture,
    religion: 0,
    capital: provinces[0] ?? 0,
  });
  for (const p of provinces) s.provinces.ownerId[p] = id;
  s.polities.treasury[id] = treasury;
  return id;
}

/** One month of the economy, then the slavery system. */
function month(s: SimState, map = rowMap(2, chain(2)), content = realContent) {
  const ctx = createPopContext(content);
  computeEconomy(ctx, s, map);
  createSlaverySystem(ctx).run(s, map);
  return ctx;
}

describe('slavery: work (D35)', () => {
  test('where food is short without them, slaves farm at `output` of a farmer', () => {
    const map = rowMap(1, [], [], { 0: { areaKm2: 100 } });
    const food = (farmers: number, n: number) => {
      const s = createState(map, 1);
      add(s, { size: farmers });
      if (n > 0) add(s, { job: Job.Slave, size: n });
      const ctx = createPopContext(realContent);
      computeEconomy(ctx, s, map);
      return { ctx, food: (ctx.foodRatio[0] ?? 0) * (farmers + n) };
    };
    const { ctx, food: withSlaves } = food(1000, 100);
    expect(ctx.slavesFarm[0]).toBe(1);
    // As much food as 1000 + output × 100 farmers would grow.
    expect(withSlaves).toBeCloseTo(food(1000 + S.output * 100, 0).food);
    expect(withSlaves).toBeGreaterThan(food(1000, 0).food);
    expect(at(ctx.marginal, 0, Job.Slave)).toBeCloseTo(S.output * at(ctx.marginal, 0, Job.Farmer));
  });

  test('where food is plentiful, slaves make goods', () => {
    const map = rowMap(1, []);
    const s = createState(map, 1);
    add(s, { size: 1000 });
    add(s, { job: Job.Slave, size: 100 });
    const ctx = createPopContext(realContent);
    computeEconomy(ctx, s, map);
    expect(ctx.slavesFarm[0]).toBe(0);
    expect(ctx.goodsRatio[0]).toBeCloseTo((S.output * 100 * P.goodsPerArtisan) / 1100);
    expect(at(ctx.marginal, 0, Job.Slave)).toBeCloseTo(S.output * P.goodsPerArtisan);
  });
});

describe('slavery: sources and freedom (D35)', () => {
  test('debt: hungry producers in owned provinces sell themselves; unowned and fed ones do not', () => {
    const map = rowMap(3, [], [], { 0: { areaKm2: 10 }, 1: { areaKm2: 10 } });
    const s = createState(map, 1);
    owner(s, [0, 2]);
    for (let p = 0; p < 3; p++) add(s, { province: p, size: 10_000 });
    const ctx = month(s, map, only({ debtMonthly: S.debtMonthly }));
    const short = 1 - at(ctx.jobFed, 0, Job.Farmer);
    expect(short).toBeGreaterThan(0.5);
    expect(slaves(s, 0)).toBeCloseTo(Math.round(10_000 * S.debtMonthly * short), -1);
    expect(slaves(s, 0)).toBeGreaterThan(0);
    expect(slaves(s, 1)).toBe(0); // unowned
    expect(slaves(s, 2)).toBe(0); // fed
    expect(
      ctx.ledger.provinces[0]?.get(ledgerKey(Dim.Job, Job.Slave))?.current[Cause.Enslaved],
    ).toBe(slaves(s, 0));
  });

  test('manumission frees slaves into the best producer job', () => {
    const map = rowMap(1, []);
    const s = createState(map, 1);
    add(s, { size: 1000 });
    add(s, { job: Job.Slave, size: 10_000 });
    month(s, map, only({ manumissionMonthly: S.manumissionMonthly }));
    expect(slaves(s, 0)).toBe(10_000 - 10_000 * S.manumissionMonthly);
    expect(people(s, (id) => s.pops.job[id] === Job.Farmer)).toBe(
      1000 + 10_000 * S.manumissionMonthly,
    );
  });

  test('a successful revolt frees the province’s slaves', () => {
    const map = rowMap(1, []);
    const s = createState(map, 1);
    owner(s, [0]);
    add(s, { culture: foreign, size: 900, unrest: 0.8 });
    add(s, { culture: foreign, job: Job.Slave, size: 300, unrest: 0.8 });
    const ctx = createPopContext(withPopParams({ revoltMonthly: 1 }));
    createRevoltSystem(ctx).run(s, map);
    expect(s.provinces.ownerId[0]).toBe(1);
    expect(slaves(s, 0)).toBe(0);
    expect(people(s)).toBe(1200);
  });

  test('slaves in owned provinces carry the bondage unrest part', () => {
    const map = rowMap(1, []);
    const s = createState(map, 1);
    owner(s, [0]);
    add(s, { size: 700 });
    add(s, { job: Job.Slave, size: 300 });
    const ctx = createPopContext(realContent);
    computeEconomy(ctx, s, map);
    createUnrestSystem(ctx).run(s, map);
    expect(ctx.unrestParts[0 * UNREST_PARTS + UnrestPart.Bondage]).toBeCloseTo(0.3 * S.unrest);
    expect(s.pops.unrest[1]).toBeGreaterThan(s.pops.unrest[0] ?? 0);
  });
});

describe('slavery: trade (D35)', () => {
  /** Province 0 has plenty of goods (slaves worth little); province 1 has none. */
  function market(buyerTreasury: number, ownBoth = false): SimState {
    const s = createState(rowMap(2, chain(2)), 1);
    const seller = owner(s, ownBoth ? [0, 1] : [0]);
    if (!ownBoth) owner(s, [1], 0, buyerTreasury);
    s.polities.treasury[seller] = 0;
    add(s, { size: 1000 });
    add(s, { job: Job.Artisan, size: 1000 });
    add(s, { job: Job.Slave, size: 10_000 });
    add(s, { province: 1, size: 1000 });
    return s;
  }
  // No tax, so treasuries change only by trade.
  const trade = withPopParams({ ...only({ tradeMonthly: S.tradeMonthly }).pops, taxRate: 0 });

  test('slaves move to where they are worth more; the buyer pays the seller', () => {
    const s = market(1e6);
    month(s, undefined, trade);
    const moved = slaves(s, 1);
    expect(moved).toBe(10_000 * S.tradeMonthly);
    expect(s.polities.treasury[0]).toBe(moved * S.price);
    expect(s.polities.treasury[1]).toBe(1e6 - moved * S.price);
    expect([...s.provinces.slaveImports]).toEqual([-moved, moved]);
  });

  test('buyers spend no more than their treasury; trade within a polity is free', () => {
    const poor = market(S.price * 7.5);
    month(poor, undefined, trade);
    expect(slaves(poor, 1)).toBe(7);
    expect(poor.polities.treasury[1]).toBeCloseTo(S.price * 0.5);
    const own = market(0, true);
    month(own, undefined, trade);
    expect(slaves(own, 1)).toBe(10_000 * S.tradeMonthly);
    expect(own.polities.treasury[0]).toBe(0);
  });

  test('unowned land buys no slaves', () => {
    const s = market(1e6);
    s.provinces.ownerId[1] = NO_OWNER;
    month(s, undefined, trade);
    expect(slaves(s, 1)).toBe(0);
  });

  test('large yearly imports are logged on 1 Jan', () => {
    const map = rowMap(2, []);
    const s = createState(map, 1);
    owner(s, [0]);
    const ctx = createPopContext(realContent);
    computeEconomy(ctx, s, map);
    ctx.people[0] = 5000;
    ctx.foodRatio[0] = 1;
    s.provinces.slaveImports[0] = S.largeTrade * 5000;
    s.day = 365;
    createChronicleSystem(ctx).run(s, map);
    expect(s.events).toEqual([
      { day: 365, type: 'slave-trade', province: 0, polity: 0, other: NO_OWNER },
    ]);
    expect([...s.provinces.slaveImports]).toEqual([0, 0]);
  });
});

describe('slavery: raids (D35)', () => {
  const map = rowMap(3, chain(3));
  const raids = withPopParams({ slavery: { ...S, raidYearlyChance: 1 } });

  function setup(defenders: number): SimState {
    const s = createState(map, 1);
    owner(s, [0]);
    add(s, { size: 10_000 });
    add(s, { job: Job.Warrior, size: 500 });
    add(s, { province: 1, culture: foreign, size: 10_000 });
    if (defenders > 0) add(s, { province: 1, culture: foreign, job: Job.Warrior, size: defenders });
    return s;
  }

  test('a strong polity raids a weak foreign neighbour and carries off slaves', () => {
    const s = setup(0);
    createWarSystems(createPopContext(raids)).declare.run(s, map);
    expect(s.events).toEqual([{ day: 0, type: 'raid', province: 1, polity: 0, other: NO_OWNER }]);
    expect(slaves(s, 0)).toBeCloseTo(10_000 * S.raidTaken);
    expect(people(s, (id) => s.pops.province[id] === 1)).toBeCloseTo(10_000 * (1 - S.raidTaken));
  });

  test('a small raid carries off slaves but is not logged (D40)', () => {
    const s = setup(0);
    const content = { ...raids, pops: { ...raids.pops, raidMinPeople: 10_000 * S.raidTaken + 1 } };
    createWarSystems(createPopContext(content)).declare.run(s, map);
    expect(s.events).toEqual([]);
    expect(slaves(s, 0)).toBeCloseTo(10_000 * S.raidTaken);
  });

  test('no raid on a well-defended province, nor on kin', () => {
    const s = setup(500);
    createWarSystems(createPopContext(raids)).declare.run(s, map);
    expect(s.events).toEqual([]);
    const kin = createState(map, 1);
    owner(kin, [0]);
    add(kin, { job: Job.Warrior, size: 500 });
    add(kin, { province: 1, size: 10_000 });
    createWarSystems(createPopContext(raids)).declare.run(kin, map);
    expect(kin.events).toEqual([]);
  });
});

test('slavery is deterministic', () => {
  const run = () => {
    const s = createState(rowMap(2, chain(2)), 9);
    owner(s, [0]);
    owner(s, [1], 0, 1000);
    add(s, { size: 999, culture: 1 });
    add(s, { job: Job.Artisan, size: 777 });
    add(s, { job: Job.Slave, size: 3333 });
    add(s, { province: 1, size: 555 });
    for (let i = 0; i < 6; i++) month(s);
    return hashState(s);
  };
  expect(run()).toBe(run());
});
