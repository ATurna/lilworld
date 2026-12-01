import { describe, expect, test } from 'vitest';
import type { Content, PopParams } from '../../../src/sim/content';
import { addPolity, createState, Job, PolityKind, type SimState } from '../../../src/sim/state';
import {
  createPopContext,
  JOB_COUNT,
  UnrestPart,
  UNREST_PARTS,
} from '../../../src/sim/systems/context';
import { createConversionSystem } from '../../../src/sim/systems/conversion';
import { computeEconomy } from '../../../src/sim/systems/economy';
import { createTreasurySystem } from '../../../src/sim/systems/treasury';
import { createUnrestSystem } from '../../../src/sim/systems/unrest';
import { add, people, realContent, rowMap, withPopParams } from '../helpers';

// Province 0 is small (crowded: food short); province 1 is roomy. Province 2 is unowned.
const map = rowMap(3, [], [], { 0: { areaKm2: 100 } });

/** Polity 0 (culture 0, religion 0) owns provinces 0 and 1 with `treasury`. */
function polity(treasury: number): SimState {
  const s = createState(map, 1);
  addPolity(s.polities, {
    name: 'Uruk',
    kind: PolityKind.CityState,
    culture: 0,
    religion: 0,
    capital: 1,
  });
  s.provinces.ownerId[0] = 0;
  s.provinces.ownerId[1] = 0;
  s.polities.treasury[0] = treasury;
  return s;
}

/** No tax, so the treasury holds exactly what each test gives it. */
const params = (over: Partial<PopParams> = {}): Content => withPopParams({ taxRate: 0, ...over });

function spend(s: SimState, content: Content = params()) {
  const ctx = createPopContext(content);
  computeEconomy(ctx, s, map);
  const before = Float64Array.from(ctx.jobFed);
  createTreasurySystem(ctx).run(s, map);
  return { ctx, before };
}

const fed = (ctx: { jobFed: Float64Array }, p: number, job: Job) =>
  ctx.jobFed[p * JOB_COUNT + job] ?? 0;

describe('treasury spending (D30)', () => {
  test('warriors are paid first; paid warriors stay', () => {
    const s = polity(1e6);
    add(s, { province: 1, size: 5000 });
    add(s, { province: 1, job: Job.Warrior, size: 200 });
    spend(s);
    expect(s.polities.treasury[0]).toBeLessThanOrEqual(1e6 - 200 * realContent.pops.warriorUpkeep);
    expect(people(s, (id) => s.pops.job[id] === Job.Warrior)).toBe(200);
  });

  test('unpaid warriors drift back to farming', () => {
    const s = polity(0);
    add(s, { province: 1, size: 5000 });
    add(s, { province: 1, job: Job.Warrior, size: 200 });
    spend(s, params({ unpaidDesertion: 0.5 }));
    expect(people(s, (id) => s.pops.job[id] === Job.Warrior)).toBe(100);
    expect(people(s)).toBe(5200);
  });

  test('half-paid warriors desert at half the rate', () => {
    const s = polity(100 * realContent.pops.warriorUpkeep);
    add(s, { province: 1, size: 5000 });
    add(s, { province: 1, job: Job.Warrior, size: 200 });
    spend(s, params({ unpaidDesertion: 0.5 }));
    expect(people(s, (id) => s.pops.job[id] === Job.Warrior)).toBe(150);
    expect(s.polities.treasury[0]).toBe(0);
  });

  test('dependants are fed before famine relief', () => {
    const crowded = (treasury: number) => {
      const s = polity(treasury);
      add(s, { province: 0, size: 1000 });
      add(s, { province: 0, job: Job.Priest, size: 50 });
      return s;
    };
    const probe = spend(crowded(0)).before;
    const priestGap = 50 * (1 - (probe[0 * JOB_COUNT + Job.Priest] ?? 0));
    expect(priestGap).toBeGreaterThan(0);
    // Exactly enough for the priests: farmers get nothing.
    const t = crowded(priestGap);
    const { ctx, before } = spend(t);
    expect(fed(ctx, 0, Job.Priest)).toBeCloseTo(1, 9);
    expect(fed(ctx, 0, Job.Farmer)).toBe(before[0 * JOB_COUNT + Job.Farmer]);
    expect(t.polities.treasury[0]).toBeCloseTo(0, 6);
  });

  test('famine relief feeds a starving province and raises needs met', () => {
    const starving = (treasury: number) => {
      const s = polity(treasury);
      const id = add(s, { province: 0, size: 1000 });
      const { ctx } = spend(s);
      return { ctx, met: s.pops.needsMet[id] ?? 0 };
    };
    const poor = starving(0);
    const fedWell = starving(1e6);
    expect(poor.ctx.foodRatio[0]).toBeLessThan(1);
    expect(fed(fedWell.ctx, 0, Job.Farmer)).toBeCloseTo(1, 9);
    expect(fedWell.ctx.needsMet[0]).toBeGreaterThan(poor.ctx.needsMet[0] ?? 1);
    expect(fedWell.met).toBeGreaterThan(poor.met);
    expect(fedWell.ctx.relief[0]).toBeGreaterThan(0);
  });

  test('unowned land gets nothing; well-fed provinces get no relief', () => {
    const s = polity(1e6);
    add(s, { province: 1, size: 1000 });
    add(s, { province: 2, size: 1000 });
    const { ctx } = spend(s);
    expect(ctx.relief[1]).toBe(0);
    expect(ctx.relief[2]).toBe(0);
    expect(ctx.offering[2]).toBe(0);
  });

  test('feasts calm restless provinces', () => {
    const run = (treasury: number) => {
      const s = polity(treasury);
      const id = add(s, { province: 1, culture: 5, religion: 5, size: 1000, unrest: 0.5 });
      const { ctx } = spend(s);
      createUnrestSystem(ctx).run(s, map);
      return { unrest: s.pops.unrest[id] ?? 0, ctx };
    };
    const rich = run(1e6);
    const broke = run(0);
    expect(rich.ctx.feast[1]).toBeCloseTo(realContent.pops.feastCalm, 9);
    expect(broke.ctx.feast[1]).toBe(0);
    expect(rich.unrest).toBeLessThan(broke.unrest);
    expect(rich.ctx.unrestParts[1 * UNREST_PARTS + UnrestPart.Feasts]).toBeCloseTo(
      -realContent.pops.feastCalm,
      9,
    );
  });

  test("offerings convert pops to the owner's religion", () => {
    const content = params({ offeringConversion: 1, conversionYearly: 0 });
    const run = (treasury: number) => {
      const s = polity(treasury);
      add(s, { province: 1, religion: 3, size: 12_000 });
      const { ctx } = spend(s, content);
      createConversionSystem(ctx).run(s, map);
      return people(s, (id) => s.pops.religion[id] === 0);
    };
    expect(run(1e6)).toBe(1000);
    expect(run(0)).toBe(0);
  });

  test('the treasury never goes negative', () => {
    for (const t of [0, 1, 37.5, 500]) {
      const s = polity(t);
      add(s, { province: 0, size: 1000, unrest: 0.5, culture: 4 });
      add(s, { province: 0, job: Job.Priest, size: 50 });
      add(s, { province: 1, job: Job.Warrior, size: 300 });
      spend(s);
      expect(s.polities.treasury[0]).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('treasury building (D30)', () => {
  const B = realContent.pops.building;
  const T = realContent.tech;
  const IRRIGATION = 1 << T.irrigationTech;
  const MONUMENTS = 1 << T.monumentTech;
  const build = (over: Partial<typeof B> = {}) =>
    params({ building: { ...B, ...over }, offeringCost: 0, feastCost: 0 });

  /** Polity 0 with 1,000 farmers in crowded province 0 and 2,000 in roomy province 1. */
  function towns(treasury: number, techs: number): SimState {
    const s = polity(treasury);
    s.polities.techs[0] = techs;
    add(s, { province: 0, size: 1000 });
    add(s, { province: 1, size: 2000 });
    return s;
  }

  test('nothing is built without the techs', () => {
    const s = towns(1e9, 0);
    spend(s, build());
    expect(Array.from(s.provinces.irrigation)).toEqual([0, 0, 0]);
    expect(Array.from(s.provinces.monuments)).toEqual([0, 0, 0]);
  });

  test('irrigation goes to the most crowded farmland, one work a month, priced by people × level', () => {
    const s = towns(1e9, IRRIGATION | MONUMENTS);
    s.provinces.irrigation[0] = 2;
    const before = s.polities.treasury[0] ?? 0;
    const { ctx } = spend(s, build({ irrigationUpkeep: 0 }));
    expect(Array.from(s.provinces.irrigation)).toEqual([3, 0, 0]);
    expect(Array.from(s.provinces.monuments)).toEqual([0, 0, 0]);
    // Besides the work, only famine relief for crowded province 0 was paid.
    const relief = (ctx.relief[0] ?? 0) + (ctx.relief[1] ?? 0);
    expect(before - (s.polities.treasury[0] ?? 0) - relief).toBeCloseTo(
      1000 * B.irrigationCost * 3,
      6,
    );
  });

  test('a monument in the most populous province when no farmland is crowded enough', () => {
    const s = towns(1e9, IRRIGATION | MONUMENTS);
    spend(s, build({ irrigateAbove: 10 }));
    expect(Array.from(s.provinces.monuments)).toEqual([0, 1, 0]);
  });

  test('monuments are logged only from monumentMinLevel (D40)', () => {
    const s = towns(1e9, IRRIGATION | MONUMENTS);
    const content = { ...build({ irrigateAbove: 10 }) };
    const at = (level: number) =>
      ({ ...content, pops: { ...content.pops, monumentMinLevel: level } }) as Content;
    spend(s, at(3));
    spend(s, at(3));
    expect(Array.from(s.provinces.monuments)).toEqual([0, 2, 0]);
    expect(s.events).toEqual([]);
    spend(s, at(3));
    expect(s.events).toEqual([{ day: 0, type: 'monument', province: 1, polity: 0, other: 3 }]);
  });

  test('works stop at maxLevel', () => {
    const s = towns(1e9, IRRIGATION | MONUMENTS);
    s.provinces.irrigation[0] = B.maxLevel;
    s.provinces.irrigation[1] = B.maxLevel;
    s.provinces.monuments[0] = B.maxLevel;
    s.provinces.monuments[1] = B.maxLevel;
    spend(s, build({ irrigationUpkeep: 0 }));
    expect(Array.from(s.provinces.irrigation)).toEqual([B.maxLevel, B.maxLevel, 0]);
    expect(Array.from(s.provinces.monuments)).toEqual([B.maxLevel, B.maxLevel, 0]);
  });

  test('a reserve of reserveMonths of upkeep is kept', () => {
    const upkeep = 100 * realContent.pops.warriorUpkeep;
    // 2,100 people in roomy province 1 (no relief needed): the monument costs this.
    const cost = 2100 * B.monumentCost;
    const run = (extra: number) => {
      const s = polity(upkeep + B.reserveMonths * upkeep + cost + extra);
      s.polities.techs[0] = MONUMENTS;
      add(s, { province: 1, size: 2000 });
      add(s, { province: 1, job: Job.Warrior, size: 100 });
      spend(s, build());
      return s.provinces.monuments[1];
    };
    expect(run(-1)).toBe(0);
    expect(run(1)).toBe(1);
  });

  test('unkept works lose levels; paid works stay; unowned land always decays', () => {
    const run = (treasury: number) => {
      const s = towns(treasury, 0);
      s.provinces.irrigation[0] = 3;
      s.provinces.irrigation[2] = 2;
      s.provinces.monuments[1] = 4;
      s.provinces.monuments[2] = 1;
      spend(s, build({ irrigationDecay: 1, monumentDecay: 1 }));
      return [Array.from(s.provinces.irrigation), Array.from(s.provinces.monuments)];
    };
    expect(run(1e9)).toEqual([
      [3, 0, 1],
      [0, 4, 0],
    ]);
    expect(run(0)).toEqual([
      [2, 0, 1],
      [0, 3, 0],
    ]);
    // Decay is not a chronicle event.
    const s = towns(0, 0);
    s.provinces.monuments[1] = 2;
    spend(s, build({ monumentDecay: 1 }));
    expect(s.events).toEqual([]);
  });

  test('upkeep is charged per level per person for irrigation and monuments', () => {
    const s = polity(1e6);
    add(s, { province: 1, size: 2000 });
    s.provinces.irrigation[1] = 3;
    s.provinces.monuments[1] = 2;
    spend(s, build());
    expect(1e6 - (s.polities.treasury[0] ?? 0)).toBeCloseTo(
      2000 * (3 * B.irrigationUpkeep + 2 * B.monumentUpkeep),
      6,
    );
  });

  test('monuments take monumentCalm per level off the unrest target', () => {
    const s = polity(0);
    s.provinces.monuments[1] = 2;
    add(s, { province: 1, culture: 5, size: 1000 });
    const { ctx } = spend(s);
    createUnrestSystem(ctx).run(s, map);
    expect(ctx.unrestParts[1 * UNREST_PARTS + UnrestPart.Monuments]).toBeCloseTo(
      -2 * B.monumentCalm,
      9,
    );
  });
});
