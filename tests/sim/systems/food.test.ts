import { describe, expect, test } from 'vitest';
import { createState, Job } from '../../../src/sim/state';
import { createPopContext, JOB_COUNT } from '../../../src/sim/systems/context';
import { computeFood } from '../../../src/sim/systems/food';
import { add, realContent, rowMap, withPopParams } from '../helpers';

const farmer = realContent.pops.foodJobs[Job.Farmer];
const herder = realContent.pops.foodJobs[Job.Herder];

function run(map = rowMap(3, []), setup: (s: ReturnType<typeof createState>) => void = () => {}) {
  const s = createState(map, 1);
  setup(s);
  const ctx = createPopContext(realContent);
  computeFood(ctx, s, map);
  return { s, ctx };
}

describe('food', () => {
  test('fed farmers, unfed specialists, empty land counts as fed', () => {
    const { s, ctx } = run(rowMap(3, []), (s) => {
      add(s, { province: 0, job: Job.Farmer, size: 1000 });
      add(s, { province: 1, job: Job.Priest, size: 1000 });
    });
    expect(ctx.needsMet[0]).toBe(1);
    expect(ctx.needsMet[1]).toBe(0);
    expect(ctx.needsMet[2]).toBe(1);
    expect(s.pops.needsMet[0]).toBe(1);
    expect(s.pops.needsMet[1]).toBe(0);
  });

  test('yield of one more worker falls smoothly as land fills, to overflowYield', () => {
    const cap = 10_000 * (farmer?.perKm2 ?? 0);
    const yieldAt = (size: number) =>
      run(rowMap(1, []), (s) => add(s, { size })).ctx.marginal[Job.Farmer] ?? 0;
    expect(yieldAt(1)).toBeCloseTo(farmer?.feeds ?? 0, 3);
    expect(yieldAt(cap / 2)).toBeLessThan(yieldAt(cap / 4));
    expect(yieldAt(cap * 2)).toBeCloseTo((farmer?.feeds ?? 0) * realContent.pops.overflowYield);
  });

  test('total food is the integral of the marginal yield', () => {
    const food = (size: number) => {
      const { ctx } = run(rowMap(1, []), (s) => add(s, { size }));
      return (ctx.needsMet[0] ?? 0) * size;
    };
    // Below full needs, food = needsMet × people. Use a province small enough to be hungry.
    const small = (size: number) => {
      const map = rowMap(1, [], [], { 0: { areaKm2: 100 } });
      const { ctx } = run(map, (s) => add(s, { size }));
      return { food: (ctx.needsMet[0] ?? 0) * size, marginal: ctx.marginal[Job.Farmer] ?? 0 };
    };
    const a = small(400);
    const b = small(401);
    expect(b.food - a.food).toBeCloseTo((a.marginal + b.marginal) / 2, 2);
    expect(food(10)).toBeCloseTo(10);
  });

  test('desert and steppe hurt farmers more than herders', () => {
    const map = rowMap(3, [], [], { 1: { desert: 1 }, 2: { steppe: 1 } });
    const { ctx } = run(map);
    const cap = (p: number, job: number) => ctx.capacity[p * JOB_COUNT + job] ?? 0;
    expect(cap(0, Job.Farmer)).toBeCloseTo(10_000 * (farmer?.perKm2 ?? 0));
    expect(cap(1, Job.Farmer) / cap(0, Job.Farmer)).toBeCloseTo(farmer?.desert ?? 0);
    expect(cap(1, Job.Herder) / cap(0, Job.Herder)).toBeCloseTo(herder?.desert ?? 0);
    expect(cap(2, Job.Herder) / cap(0, Job.Herder)).toBeGreaterThan(1);
    expect(cap(2, Job.Farmer) / cap(0, Job.Farmer)).toBeLessThan(0.5);
  });

  test('rivers add capacity per km', () => {
    const map = rowMap(2, [], [], { 1: { riverKm: 100 } });
    const { ctx } = run(map);
    const extra = (ctx.capacity[JOB_COUNT + Job.Farmer] ?? 0) - (ctx.capacity[Job.Farmer] ?? 0);
    expect(extra).toBeCloseTo(100 * (farmer?.perRiverKm ?? 0));
  });

  test('land with no capacity yields only overflow', () => {
    const content = withPopParams({});
    const map = rowMap(1, [], [], { 0: { desert: 1 } });
    const s = createState(map, 1);
    add(s, { job: Job.Farmer, size: 10 });
    const ctx = createPopContext({
      ...content,
      pops: {
        ...content.pops,
        foodJobs: content.pops.foodJobs.map((f) => (f ? { ...f, desert: 0 } : f)),
      },
    });
    computeFood(ctx, s, map);
    expect(ctx.marginal[Job.Farmer]).toBeCloseTo((farmer?.feeds ?? 0) * content.pops.overflowYield);
  });
});
