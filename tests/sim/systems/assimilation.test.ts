import { describe, expect, test } from 'vitest';
import { createState } from '../../../src/sim/state';
import { createAssimilationSystem } from '../../../src/sim/systems/assimilation';
import { createPopContext } from '../../../src/sim/systems/context';
import { createConversionSystem } from '../../../src/sim/systems/conversion';
import { add, people, realContent, rowMap, withPopParams } from '../helpers';

const map = rowMap(1, []);
const cultures = realContent.cultures;
const sameGroup = cultures.findIndex((c, i) => i > 0 && c.group === cultures[0]?.group);
const otherGroup = cultures.findIndex((c) => c.group !== cultures[0]?.group);

function years(
  n: number,
  system: 'assimilation' | 'conversion',
  setup: (s: ReturnType<typeof createState>) => void,
) {
  const ctx = createPopContext(withPopParams({ assimilationYearly: 0.2, conversionYearly: 0.2 }));
  const sys =
    system === 'assimilation' ? createAssimilationSystem(ctx) : createConversionSystem(ctx);
  const s = createState(map, 1);
  setup(s);
  for (let i = 0; i < 12 * n; i++) sys.run(s, map);
  return s;
}

describe('assimilation', () => {
  test('minorities take on the majority culture; people are conserved', () => {
    const s = years(5, 'assimilation', (s) => {
      add(s, { culture: 0, size: 9000 });
      add(s, { culture: otherGroup, size: 1000 });
    });
    expect(people(s, (id) => s.pops.culture[id] === otherGroup)).toBeLessThan(1000);
    expect(people(s)).toBeCloseTo(10_000);
  });

  test('faster within the same culture group', () => {
    const left = (minority: number) => {
      const s = years(5, 'assimilation', (s) => {
        add(s, { culture: 0, size: 9000 });
        add(s, { culture: minority, size: 1000 });
      });
      return people(s, (id) => s.pops.culture[id] === minority);
    };
    expect(left(sameGroup)).toBeLessThan(left(otherGroup));
  });

  test('religion is kept when culture changes', () => {
    const s = years(5, 'assimilation', (s) => {
      add(s, { culture: 0, religion: 0, size: 9000 });
      add(s, { culture: otherGroup, religion: 4, size: 1000 });
    });
    expect(
      people(s, (id) => s.pops.culture[id] === 0 && s.pops.religion[id] === 4),
    ).toBeGreaterThan(0);
  });
});

describe('conversion', () => {
  test('minority religions convert to the majority; culture is kept; people are conserved', () => {
    const s = years(5, 'conversion', (s) => {
      add(s, { culture: 0, religion: 0, size: 9000 });
      add(s, { culture: 5, religion: 3, size: 1000 });
    });
    expect(people(s, (id) => s.pops.religion[id] === 3)).toBeLessThan(1000);
    expect(people(s, (id) => s.pops.culture[id] === 5)).toBeCloseTo(1000);
    expect(people(s)).toBeCloseTo(10_000);
  });

  test('a lone pop has nothing to convert to', () => {
    const s = years(5, 'conversion', (s) => add(s, { religion: 3, size: 1000 }));
    expect(s.pops.religion[0]).toBe(3);
  });
});
