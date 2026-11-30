import { describe, expect, test } from 'vitest';
import { addPolity, createState, Job, PolityKind, type SimState } from '../../../src/sim/state';
import { createPopContext, UNREST_PARTS, UnrestPart } from '../../../src/sim/systems/context';
import { computeEconomy } from '../../../src/sim/systems/economy';
import { createUnrestSystem } from '../../../src/sim/systems/unrest';
import { add, realContent, rowMap, withPopParams } from '../helpers';

const P = realContent.pops;
const map = rowMap(2, []);

/** Province 0 owned by a polity of culture 0, religion 0; province 1 unowned. */
function owned(): SimState {
  const s = createState(map, 1);
  const id = addPolity(s.polities, {
    name: 'Uruk',
    kind: PolityKind.CityState,
    culture: 0,
    religion: 0,
    capital: 0,
  });
  s.provinces.ownerId[0] = id;
  return s;
}

function month(s: SimState, content = realContent) {
  const ctx = createPopContext(content);
  computeEconomy(ctx, s, map);
  createUnrestSystem(ctx).run(s, map);
  return ctx;
}

describe('unrest (D31)', () => {
  test('moves unrestMonthly of the way toward its target', () => {
    const s = owned();
    const id = add(s, { needsMet: 0.4, size: 1000 });
    // No warriors, so nothing calms it. needsMet is recomputed by the economy; pin hunger via it.
    const ctx = month(s);
    const needs = s.pops.needsMet[id] ?? 1;
    const target = P.unrestHunger * (1 - needs) + P.unrestTax * P.taxRate;
    expect(s.pops.unrest[id]).toBeCloseTo(target * P.unrestMonthly, 10);
    expect(ctx.unrestParts[UnrestPart.Tax]).toBeCloseTo(P.unrestTax * P.taxRate);
  });

  test('foreign culture and religion raise it; the owner’s own people feel only tax and hunger', () => {
    const s = owned();
    const own = add(s, { culture: 0, religion: 0 });
    const foreign = add(s, { culture: 3, religion: 2 });
    const ctx = month(s);
    const diff = (s.pops.unrest[foreign] ?? 0) - (s.pops.unrest[own] ?? 0);
    expect(diff).toBeCloseTo((P.unrestCulture + P.unrestReligion) * P.unrestMonthly, 10);
    // Parts are people-weighted province averages: half the people are foreign.
    expect(ctx.unrestParts[UnrestPart.Culture]).toBeCloseTo(P.unrestCulture / 2);
    expect(ctx.unrestParts[UnrestPart.Religion]).toBeCloseTo(P.unrestReligion / 2);
  });

  test('warriors calm it, never below zero; the parts add up to the target', () => {
    const calmed = (warriors: number) => {
      const s = owned();
      const id = add(s, { culture: 3, size: 1000 });
      if (warriors > 0) add(s, { job: Job.Warrior, size: warriors });
      const ctx = month(s);
      return { unrest: s.pops.unrest[id] ?? 0, ctx };
    };
    expect(calmed(50).unrest).toBeLessThan(calmed(0).unrest);
    const many = calmed(5000);
    expect(many.unrest).toBe(0);
    let target = 0;
    for (let k = 0; k < UNREST_PARTS; k++) target += many.ctx.unrestParts[k] ?? 0;
    expect(target).toBeCloseTo(0, 10);
  });

  test('fades on unowned land', () => {
    const s = owned();
    const id = add(s, { province: 1, unrest: 0.5 });
    month(s);
    expect(s.pops.unrest[id]).toBeCloseTo(0.5 * (1 - P.unrestMonthly), 10);
  });

  test('stays within 0–1 with extreme weights', () => {
    const content = withPopParams({
      unrestHunger: 1,
      unrestCulture: 1,
      unrestReligion: 1,
      unrestMonthly: 1,
    });
    const s = owned();
    const id = add(s, { culture: 3, religion: 2 });
    month(s, content);
    expect(s.pops.unrest[id]).toBe(1);
  });
});
