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
