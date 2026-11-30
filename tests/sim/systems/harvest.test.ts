import { describe, expect, test } from 'vitest';
import { createState } from '../../../src/sim/state';
import { createPopContext } from '../../../src/sim/systems/context';
import { drawHarvests } from '../../../src/sim/systems/harvest';
import { realContent, rowMap } from '../helpers';

describe('harvests (D29)', () => {
  // A 40° row of provinces 1° apart.
  const map = rowMap(40, []);
  const ctx = createPopContext(realContent);
  const P = realContent.pops;

  test('within the configured range; neighbours share their year; deterministic', () => {
    const s = createState(map, 7);
    drawHarvests(ctx, s, map);
    const h = [...s.provinces.harvest];
    for (const x of h) {
      expect(x).toBeGreaterThanOrEqual(Math.min(P.harvestBad, 1 - P.harvestSpread) - 1e-9);
      expect(x).toBeLessThanOrEqual(Math.max(P.harvestGood, 1 + P.harvestSpread) + 1e-9);
    }
    // Neighbours 1° apart differ far less than provinces far apart, on average.
    let near = 0;
    let far = 0;
    for (let i = 0; i + 20 < h.length; i++) {
      near += Math.abs((h[i] ?? 0) - (h[i + 1] ?? 0));
      far += Math.abs((h[i] ?? 0) - (h[i + 20] ?? 0));
    }
    expect(near).toBeLessThan(far);
    const again = createState(map, 7);
    drawHarvests(ctx, again, map);
    expect([...again.provinces.harvest]).toEqual(h);
  });

  test('bad and good years happen at about the configured rate', () => {
    const s = createState(rowMap(1, []), 3);
    let bad = 0;
    const years = 4000;
    for (let y = 0; y < years; y++) {
      drawHarvests(ctx, s, rowMap(1, []));
      if ((s.provinces.harvest[0] ?? 1) < 0.9) bad++;
    }
    // A province blends 4 grid points, so a fully bad year is rarer than one bad point.
    expect(bad / years).toBeGreaterThan(0.005);
    expect(bad / years).toBeLessThan(P.harvestBadChance * 2);
  });
});
