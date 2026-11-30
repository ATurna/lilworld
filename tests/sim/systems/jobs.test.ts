import { describe, expect, test } from 'vitest';
import { createState, findPop, Job } from '../../../src/sim/state';
import { createPopContext } from '../../../src/sim/systems/context';
import { createEconomySystem as createFoodSystem } from '../../../src/sim/systems/economy';
import { createJobSystem } from '../../../src/sim/systems/jobs';
import { add, people, realContent, rowMap, withPopParams } from '../helpers';

function months(n: number, setup: (s: ReturnType<typeof createState>) => void, rate = 0.05) {
  const map = rowMap(1, []);
  const ctx = createPopContext(withPopParams({ jobChangeMonthly: rate }));
  const systems = [createFoodSystem(ctx), createJobSystem(ctx)];
  const s = createState(map, 1);
  setup(s);
  for (let i = 0; i < n; i++) for (const sys of systems) sys.run(s, map);
  return s;
}

describe('job change', () => {
  test('hunters take up farming where farming is practised and land is free', () => {
    const s = months(12, (s) => {
      add(s, { job: Job.HunterGatherer, size: 1000 });
      add(s, { job: Job.Farmer, size: 50 });
    });
    const hunters = people(s, (id) => s.pops.job[id] === Job.HunterGatherer);
    expect(hunters).toBeLessThan(1000);
    expect(people(s)).toBeCloseTo(1050);
  });

  test('nobody takes up a job no one in the province practises', () => {
    const s = months(12, (s) => add(s, { job: Job.HunterGatherer, size: 1000 }));
    expect(findPop(s.pops, 0, 0, 0, Job.Farmer)).toBe(-1);
  });

  test('farmers on full land drift to herding', () => {
    const cap = 10_000 * (realContent.pops.foodJobs[Job.Farmer]?.perKm2 ?? 0);
    const s = months(12, (s) => {
      add(s, { job: Job.Farmer, size: cap * 2 });
      add(s, { job: Job.Herder, size: 100 });
    });
    expect(people(s, (id) => s.pops.job[id] === Job.Herder)).toBeGreaterThan(100);
  });

  test('farmers take up crafts while goods are short, and stop once there are enough', () => {
    const artisans = (months_: number) => {
      const s = months(
        months_,
        (s) => {
          add(s, { job: Job.Farmer, size: 10_000 });
          add(s, { job: Job.Artisan, size: 10 });
        },
        0.05,
      );
      return people(s, (id) => s.pops.job[id] === Job.Artisan);
    };
    const enough = 10_000 / realContent.pops.goodsPerArtisan;
    expect(artisans(6)).toBeGreaterThan(100);
    expect(artisans(240)).toBeLessThan(enough * 1.5);
  });

  test('specialists and slaves keep their jobs', () => {
    const s = months(12, (s) => {
      add(s, { job: Job.Priest, size: 100 });
      add(s, { job: Job.Slave, size: 100 });
      add(s, { job: Job.Farmer, size: 10 });
    });
    expect(s.pops.size[0]).toBe(100);
    expect(s.pops.size[1]).toBe(100);
  });
});
