import { describe, expect, test } from 'vitest';
import { addPolity, createState, Job, PolityKind } from '../../../src/sim/state';
import { createPopContext, JOB_COUNT } from '../../../src/sim/systems/context';
import { computeEconomy, scarcityValue } from '../../../src/sim/systems/economy';
import { add, realContent, rowMap } from '../helpers';

const P = realContent.pops;
const farmer = P.foodJobs[Job.Farmer];
const herder = P.foodJobs[Job.Herder];

function run(map = rowMap(3, []), setup: (s: ReturnType<typeof createState>) => void = () => {}) {
  const s = createState(map, 1);
  setup(s);
  const ctx = createPopContext(realContent);
  computeEconomy(ctx, s, map);
  return { s, ctx };
}
const at = (arr: Float64Array, p: number, job: number) => arr[p * JOB_COUNT + job] ?? NaN;

describe('economy: food (land, diminishing returns, harvest)', () => {
  test('yield of one more worker falls smoothly as land fills, to overflowYield', () => {
    const cap = 10_000 * (farmer?.perKm2 ?? 0);
    const yieldAt = (size: number) =>
      at(run(rowMap(1, []), (s) => add(s, { size })).ctx.marginal, 0, Job.Farmer);
    expect(yieldAt(1)).toBeCloseTo(farmer?.feeds ?? 0, 3);
    expect(yieldAt(cap / 2)).toBeLessThan(yieldAt(cap / 4));
    expect(yieldAt(cap * 2)).toBeCloseTo((farmer?.feeds ?? 0) * P.overflowYield);
  });

  test('total food is the integral of the marginal yield', () => {
    const food = (size: number) => {
      const { ctx } = run(rowMap(1, [], [], { 0: { areaKm2: 100 } }), (s) => add(s, { size }));
      return { food: (ctx.foodRatio[0] ?? 0) * size, marginal: at(ctx.marginal, 0, Job.Farmer) };
    };
    for (const n of [50, 150, 400]) {
      const a = food(n);
      const b = food(n + 1);
      expect(b.food - a.food).toBeCloseTo((a.marginal + b.marginal) / 2, 2);
    }
  });

  test('desert and steppe hurt farmers more than herders; rivers add capacity', () => {
    const map = rowMap(4, [], [], { 1: { desert: 1 }, 2: { steppe: 1 }, 3: { riverKm: 100 } });
    const { ctx } = run(map);
    const cap = (p: number, job: number) => at(ctx.capacity, p, job);
    expect(cap(1, Job.Farmer) / cap(0, Job.Farmer)).toBeCloseTo(farmer?.desert ?? 0);
    expect(cap(1, Job.Herder) / cap(0, Job.Herder)).toBeCloseTo(herder?.desert ?? 0);
    expect(cap(2, Job.Herder) / cap(0, Job.Herder)).toBeGreaterThan(1);
    expect(cap(2, Job.Farmer) / cap(0, Job.Farmer)).toBeLessThan(0.5);
    expect(cap(3, Job.Farmer) - cap(0, Job.Farmer)).toBeCloseTo(100 * (farmer?.perRiverKm ?? 0));
  });

  test('the harvest scales food output', () => {
    const food = (harvest: number) => {
      const { ctx } = run(rowMap(1, []), (s) => {
        s.provinces.harvest[0] = harvest;
        add(s, { size: 1000 });
      });
      return ctx.foodRatio[0] ?? 0;
    };
    expect(food(0.5)).toBeCloseTo(food(1) / 2);
  });

  test('river-fed farmland feels a bad harvest less', () => {
    const drop = (riverKm: number) => {
      const food = (harvest: number) =>
        run(rowMap(1, [], [], { 0: { riverKm } }), (s) => {
          s.provinces.harvest[0] = harvest;
          add(s, { size: 1000 });
        }).ctx.foodRatio[0] ?? 0;
      return 1 - food(0.6) / food(1);
    };
    expect(drop(0)).toBeCloseTo(0.4);
    expect(drop(200)).toBeLessThan(0.4 * (1 - P.harvestRiverDamping * 0.5));
  });

  test('irrigation works add farmer capacity and shield the harvest (D30)', () => {
    const B = P.building;
    const at2 = (level: number, harvest = 1) =>
      run(rowMap(1, []), (s) => {
        s.provinces.irrigation[0] = level;
        s.provinces.harvest[0] = harvest;
        add(s, { size: 1000 });
        add(s, { job: Job.Herder, size: 10 });
      }).ctx;
    const base = at2(0);
    const irrigated = at2(3);
    expect(at(irrigated.capacity, 0, Job.Farmer) / at(base.capacity, 0, Job.Farmer)).toBeCloseTo(
      1 + 3 * B.irrigationCapacity,
    );
    expect(at(irrigated.capacity, 0, Job.Herder)).toBe(at(base.capacity, 0, Job.Herder));
    const drop = (level: number) =>
      1 - (at2(level, 0.6).foodRatio[0] ?? 0) / (at2(level, 1).foodRatio[0] ?? 0);
    expect(drop(3)).toBeLessThan(drop(0));
  });
});

describe('economy: goods, sharing and needs (D29)', () => {
  test('artisans make goods; needsMet mixes food and goods', () => {
    const { ctx } = run(rowMap(1, []), (s) => {
      add(s, { job: Job.Farmer, size: 900 });
      add(s, { job: Job.Artisan, size: 30 });
    });
    expect(ctx.goodsRatio[0]).toBeCloseTo((30 * P.goodsPerArtisan) / 930);
    const farmerNeeds = at(ctx.jobNeeds, 0, Job.Farmer);
    // Plenty of food, goods short: needs met = food share + goods share × goods ratio.
    expect(farmerNeeds).toBeCloseTo(
      P.foodNeedWeight + (1 - P.foodNeedWeight) * (ctx.goodsRatio[0] ?? 0),
    );
  });

  test('when food is short, chiefs eat first and slaves last; food is conserved', () => {
    const { ctx } = run(rowMap(1, [], [], { 0: { areaKm2: 100 } }), (s) => {
      add(s, { job: Job.Farmer, size: 1000 });
      add(s, { job: Job.Chief, size: 20 });
      add(s, { job: Job.Slave, size: 100 });
    });
    const fed = (job: number) => at(ctx.jobFed, 0, job);
    expect(fed(Job.Chief)).toBeGreaterThan(fed(Job.Farmer));
    expect(fed(Job.Farmer)).toBeGreaterThan(fed(Job.Slave));
    const eaten = 1000 * fed(Job.Farmer) + 20 * fed(Job.Chief) + 100 * fed(Job.Slave);
    expect(eaten).toBeCloseTo((ctx.foodRatio[0] ?? 0) * 1120);
    expect(ctx.avgFed[0]).toBeCloseTo(eaten / 1120);
  });

  test('a province with no food producers starves; empty land counts as fed', () => {
    const { ctx } = run(rowMap(2, []), (s) => add(s, { job: Job.Priest, size: 100 }));
    expect(at(ctx.jobFed, 0, Job.Priest)).toBe(0);
    expect(ctx.needsMet[1]).toBe(1);
  });

  test('income values output by scarcity: goods pay while short, then barely', () => {
    const income = (artisans: number) =>
      at(
        run(rowMap(1, []), (s) => {
          add(s, { job: Job.Farmer, size: 1000 });
          add(s, { job: Job.Artisan, size: artisans });
        }).ctx.income,
        0,
        Job.Artisan,
      );
    expect(income(10)).toBeCloseTo(P.goodsPerArtisan * (1 - P.foodNeedWeight));
    expect(income(500)).toBeCloseTo(
      P.goodsPerArtisan * (1 - P.foodNeedWeight) * P.goodsSurplusValue,
    );
  });

  test('scarcity value is 1 below 0.9× need, the surplus value above 1.1×, linear between', () => {
    expect(scarcityValue(0.5, 0.3)).toBe(1);
    expect(scarcityValue(2, 0.3)).toBe(0.3);
    expect(scarcityValue(1, 0.3)).toBeCloseTo(0.65);
  });

  test('pops get their job’s needsMet', () => {
    const { s, ctx } = run(rowMap(1, [], [], { 0: { areaKm2: 100 } }), (s) => {
      add(s, { job: Job.Farmer, size: 1000 });
      add(s, { job: Job.Chief, size: 20 });
    });
    expect(s.pops.needsMet[1]).toBe(at(ctx.jobNeeds, 0, Job.Chief));
    expect(s.pops.needsMet[0]).toBeLessThan(s.pops.needsMet[1] ?? 0);
  });
});

describe('economy: tax (D31)', () => {
  const owned = (s: ReturnType<typeof createState>) => {
    addPolity(s.polities, {
      name: 'Uruk',
      kind: PolityKind.CityState,
      culture: 0,
      religion: 0,
      capital: 0,
    });
    s.provinces.ownerId[0] = 0;
  };

  test('takes taxRate of output into the treasury; what people get + tax = output', () => {
    // Few people on lots of land: a big surplus, so the full rate applies.
    const free = run(rowMap(1, []), (s) => add(s, { size: 1000 }));
    const taxed = run(rowMap(1, []), (s) => {
      owned(s);
      add(s, { size: 1000 });
    });
    const output = ((free.ctx.foodRatio[0] ?? 0) + (free.ctx.goodsRatio[0] ?? 0)) * 1000;
    const kept = ((taxed.ctx.foodRatio[0] ?? 0) + (taxed.ctx.goodsRatio[0] ?? 0)) * 1000;
    expect(taxed.ctx.tax[0]).toBeCloseTo(P.taxRate * (free.ctx.foodRatio[0] ?? 0) * 1000);
    expect(kept + (taxed.ctx.tax[0] ?? 0)).toBeCloseTo(output);
    expect(taxed.s.polities.treasury[0]).toBeCloseTo(taxed.ctx.tax[0] ?? 0);
    expect(free.ctx.tax[0]).toBe(0);
  });

  test('never takes what people need: a hungry province pays nothing', () => {
    const map = rowMap(1, [], [], { 0: { areaKm2: 10 } });
    const { s, ctx } = run(map, (s) => {
      owned(s);
      add(s, { size: 100_000 });
    });
    expect(ctx.foodRatio[0]).toBeLessThan(1);
    expect(ctx.tax[0]).toBe(0);
    expect(s.polities.treasury[0]).toBe(0);
  });
});
