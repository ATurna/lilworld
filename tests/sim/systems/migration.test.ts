import { describe, expect, test } from 'vitest';
import type { MapData } from '../../../src/sim/map';
import { createState, Job } from '../../../src/sim/state';
import { createPopContext } from '../../../src/sim/systems/context';
import { createEconomySystem as createFoodSystem } from '../../../src/sim/systems/economy';
import { createMigrationSystem } from '../../../src/sim/systems/migration';
import { add, people, realContent, rowMap } from '../helpers';

const cap = 10_000 * (realContent.pops.foodJobs[Job.Farmer]?.perKm2 ?? 0);

function months(map: MapData, n: number, setup: (s: ReturnType<typeof createState>) => void) {
  const ctx = createPopContext(realContent);
  const systems = [createFoodSystem(ctx), createMigrationSystem(ctx)];
  const s = createState(map, 1);
  setup(s);
  for (let i = 0; i < n; i++) for (const sys of systems) sys.run(s, map);
  return s;
}

const inProvince = (s: ReturnType<typeof createState>, p: number) =>
  people(s, (id) => s.pops.province[id] === p);

describe('migration', () => {
  test('crowded farmers settle free land next door, keeping culture, religion and job', () => {
    const s = months(rowMap(2, [[0, 1]]), 12, (s) =>
      add(s, { size: cap, culture: 3, religion: 2 }),
    );
    expect(inProvince(s, 1)).toBeGreaterThan(0);
    expect(people(s)).toBeCloseTo(cap);
    const id = s.pops.byProvince[1]?.[0] ?? -1;
    expect([s.pops.culture[id], s.pops.religion[id], s.pops.job[id]]).toEqual([3, 2, Job.Farmer]);
  });

  test('no move without a worthwhile gain', () => {
    const s = months(rowMap(2, [[0, 1]]), 12, (s) => {
      add(s, { size: 100 });
      add(s, { province: 1, size: 100 });
    });
    expect(inProvince(s, 0)).toBe(100);
  });

  test('sea crossings and desert destinations slow migration', () => {
    const moved = (map: MapData) =>
      inProvince(
        months(map, 12, (s) => add(s, { size: cap })),
        1,
      );
    const land = moved(rowMap(2, [[0, 1]]));
    expect(moved(rowMap(2, [], [[0, 1]]))).toBeLessThan(land);
    expect(moved(rowMap(2, [[0, 1]], [], { 1: { desert: 0.5 } }))).toBeLessThan(land);
  });

  test('slaves stay put', () => {
    const s = months(rowMap(2, [[0, 1]]), 12, (s) =>
      add(s, { job: Job.Slave, size: 100_000, needsMet: 0 }),
    );
    expect(inProvince(s, 1)).toBe(0);
  });
});
