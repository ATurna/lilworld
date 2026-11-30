import { describe, expect, test } from 'vitest';
import { Cause, TOTAL_KEY } from '../../../src/sim/ledger';
import { createState, hashState, type SimState } from '../../../src/sim/state';
import { createPopContext } from '../../../src/sim/systems/context';
import { createPlagueSystem, startPlague } from '../../../src/sim/systems/plague';
import { add, chain, people, realContent, rowMap, withPopParams } from '../helpers';

const map = rowMap(3, chain(3));
const G = realContent.pops.god;

function world(seed: number): SimState {
  const s = createState(map, seed);
  for (let p = 0; p < 3; p++) add(s, { province: p, size: 10_000 });
  return s;
}

describe('plague (M5)', () => {
  test('kills plagueMonthlyDeaths a month while it rages, then stops', () => {
    const s = world(1);
    const ctx = createPopContext(withPopParams({ god: { ...G, plagueSpread: 0 } }));
    const plague = createPlagueSystem(ctx);
    startPlague(ctx, s, 0);
    plague.run(s, map);
    expect(people(s, (id) => s.pops.province[id] === 0)).toBeCloseTo(
      10_000 * (1 - G.plagueMonthlyDeaths),
    );
    expect(ctx.ledger.provinces[0]?.get(TOTAL_KEY)?.current[Cause.Plague]).toBeCloseTo(
      -10_000 * G.plagueMonthlyDeaths,
    );
    expect(people(s, (id) => s.pops.province[id] !== 0)).toBe(20_000);
    s.day += G.plagueDays;
    const after = people(s);
    plague.run(s, map);
    expect(people(s)).toBe(after);
  });

  test('spreads to neighbours one step a month; immune provinces never catch it again', () => {
    const s = world(1);
    const ctx = createPopContext(withPopParams({ god: { ...G, plagueSpread: 1 } }));
    const plague = createPlagueSystem(ctx);
    startPlague(ctx, s, 0);
    plague.run(s, map);
    expect(s.provinces.plagueUntil[1]).toBe(G.plagueDays);
    expect(s.provinces.plagueUntil[2]).toBe(0);
    // Province 1 hasn't died yet: it caught the plague after this month's deaths.
    expect(people(s, (id) => s.pops.province[id] === 1)).toBe(10_000);
    s.day += 30;
    plague.run(s, map);
    // 0 is immune while it rages, so 1 can't reinfect it (its end day is unchanged).
    expect(s.provinces.plagueUntil[0]).toBe(G.plagueDays);
    expect(s.provinces.plagueUntil[2]).toBe(30 + G.plagueDays);
    expect(s.provinces.immuneUntil[2]).toBe(30 + G.plagueDays + G.immuneDays);
  });

  test('deterministic for a seed', () => {
    const run = () => {
      const s = world(9);
      const ctx = createPopContext(realContent);
      const plague = createPlagueSystem(ctx);
      startPlague(ctx, s, 1);
      for (let m = 0; m < 6; m++, s.day += 30) plague.run(s, map);
      return hashState(s);
    };
    expect(run()).toBe(run());
  });
});
