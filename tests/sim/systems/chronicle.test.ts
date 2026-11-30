import { describe, expect, test } from 'vitest';
import { createState, NO_OWNER, type SimState } from '../../../src/sim/state';
import { createChronicleSystem } from '../../../src/sim/systems/chronicle';
import { createPopContext, fitContext, type PopContext } from '../../../src/sim/systems/context';
import { realContent, rowMap } from '../helpers';

const P = realContent.pops;
const map = rowMap(2, []);

/** Runs the system with the given food ratio and people in province 0, on `day`. */
function month(s: SimState, ctx: PopContext, food: number, people = 5000, day = 31): void {
  fitContext(ctx, map);
  ctx.foodRatio[0] = food;
  ctx.people[0] = people;
  ctx.foodRatio[1] = 1;
  s.day = day;
  createChronicleSystem(ctx).run(s, map);
}

describe('chronicle events (D33)', () => {
  test('a famine is logged once, ends only after food recovers to famineEndsAt', () => {
    const s = createState(map, 1);
    const ctx = createPopContext(realContent);
    month(s, ctx, P.famineBelow + 0.01);
    expect(s.events).toEqual([]);
    month(s, ctx, P.famineBelow - 0.01);
    month(s, ctx, P.famineBelow - 0.2);
    month(s, ctx, (P.famineBelow + P.famineEndsAt) / 2); // recovering, not over
    month(s, ctx, P.famineBelow - 0.01);
    expect(s.events).toEqual([
      { day: 31, type: 'famine', province: 0, polity: NO_OWNER, other: NO_OWNER },
    ]);
    month(s, ctx, P.famineEndsAt);
    expect(s.provinces.famine[0]).toBe(0);
    month(s, ctx, P.famineBelow - 0.01);
    expect(s.events).toHaveLength(2);
  });

  test('small provinces are never logged', () => {
    const s = createState(map, 1);
    month(s, createPopContext(realContent), 0.1, P.chronicleMinPeople - 1);
    expect(s.events).toEqual([]);
  });

  test('mass migration: net emigration ≥ massMigration of people, checked and reset on 1 Jan', () => {
    const s = createState(map, 1);
    s.provinces.ownerId[0] = 0;
    const ctx = createPopContext(realContent);
    s.provinces.emigrants[0] = P.massMigration * 5000;
    s.provinces.emigrants[1] = -P.massMigration * 5000;
    month(s, ctx, 1, 5000, 31); // not 1 Jan: nothing yet
    expect(s.events).toEqual([]);
    month(s, ctx, 1, 5000, 365);
    expect(s.events).toEqual([
      { day: 365, type: 'migration', province: 0, polity: 0, other: NO_OWNER },
    ]);
    expect([...s.provinces.emigrants]).toEqual([0, 0]);
  });
});
