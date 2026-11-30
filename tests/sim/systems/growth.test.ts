import { describe, expect, test } from 'vitest';
import { createState, Job } from '../../../src/sim/state';
import { createPopContext, JOB_COUNT } from '../../../src/sim/systems/context';
import { computeEconomy } from '../../../src/sim/systems/economy';
import { createGrowthSystem } from '../../../src/sim/systems/growth';
import { add, realContent, rowMap } from '../helpers';

describe('growth', () => {
  const { birthRate, deathRate, hungerDeathRate } = realContent.pops;
  const map = rowMap(1, []);

  function month(
    setup: (s: ReturnType<typeof createState>) => void,
    fed: Partial<Record<Job, number>>,
    avg = 1,
  ) {
    const s = createState(map, 1);
    setup(s);
    const ctx = createPopContext(realContent);
    computeEconomy(ctx, s, map);
    for (const [job, f] of Object.entries(fed)) ctx.jobFed[Number(job)] = f;
    ctx.avgFed[0] = avg;
    createGrowthSystem(ctx).run(s, map);
    return s;
  }

  test('fed pops grow by births minus deaths; hungry pops shrink', () => {
    const s = month(
      (s) => {
        add(s, { job: Job.Farmer, size: 1000 });
        add(s, { job: Job.Herder, size: 1000 });
      },
      { [Job.Farmer]: 1, [Job.Herder]: 0.5 },
    );
    expect(s.pops.size[0]).toBeCloseTo(1000 * (1 + (birthRate - deathRate) / 12));
    expect(s.pops.size[1]).toBeCloseTo(
      1000 * (1 + (birthRate - deathRate - hungerDeathRate * 0.5) / 12),
    );
  });

  test('a goods shortage lowers needsMet but does not kill', () => {
    const s = month((s) => add(s, { job: Job.Farmer, size: 1000, needsMet: 0.8 }), {
      [Job.Farmer]: 1,
    });
    expect(s.pops.size[0]).toBeGreaterThan(1000);
  });

  test('priests, warriors and chiefs follow the province average; slaves their own share', () => {
    const s = month(
      (s) => {
        add(s, { job: Job.Chief, size: 100 });
        add(s, { job: Job.Slave, size: 100 });
      },
      { [Job.Chief]: 1, [Job.Slave]: 0.2 },
      0.6,
    );
    expect(s.pops.size[0]).toBeCloseTo(
      100 * (1 + (birthRate - deathRate - hungerDeathRate * 0.4) / 12),
    );
    expect(s.pops.size[1]).toBeCloseTo(
      100 * (1 + (birthRate - deathRate - hungerDeathRate * 0.8) / 12),
    );
  });

  test('pops below one person die out', () => {
    const s = month((s) => add(s, { size: 1 }), { [Job.Farmer]: 0 });
    expect(s.pops.alive[0]).toBe(0);
    expect(s.pops.byProvince[0]).toEqual([]);
  });

  test('JOB_COUNT covers every job', () => {
    expect(Object.keys(Job)).toHaveLength(JOB_COUNT);
  });
});
