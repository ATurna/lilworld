import { describe, expect, test } from 'vitest';
import { createState } from '../../../src/sim/state';
import { createPopContext } from '../../../src/sim/systems/context';
import { createGrowthSystem } from '../../../src/sim/systems/growth';
import { add, realContent, rowMap } from '../helpers';

describe('growth', () => {
  const { birthRate, deathRate, hungerDeathRate } = realContent.pops;
  const map = rowMap(1, []);
  const system = createGrowthSystem(createPopContext(realContent));

  test('fed pops grow by births minus deaths; hungry pops shrink', () => {
    const s = createState(map, 1);
    const fed = add(s, { size: 1000, needsMet: 1 });
    const hungry = add(s, { size: 1000, needsMet: 0.5, culture: 1 });
    system.run(s, map);
    expect(s.pops.size[fed]).toBeCloseTo(1000 * (1 + (birthRate - deathRate) / 12));
    expect(s.pops.size[hungry]).toBeCloseTo(
      1000 * (1 + (birthRate - deathRate - hungerDeathRate * 0.5) / 12),
    );
    expect(s.pops.size[hungry]).toBeLessThan(1000);
  });

  test('pops below one person die out', () => {
    const s = createState(map, 1);
    const id = add(s, { size: 1, needsMet: 0 });
    system.run(s, map);
    expect(s.pops.alive[id]).toBe(0);
    expect(s.pops.byProvince[0]).toEqual([]);
  });
});
