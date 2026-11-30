import { describe, expect, test } from 'vitest';
import { parseMap } from '../../src/sim/map';
import { nextU32 } from '../../src/sim/rng';
import {
  addPop,
  createPopStore,
  createState,
  hashState,
  Job,
  NO_OWNER,
  removePop,
  type NewPop,
} from '../../src/sim/state';

const map = parseMap({
  provinces: [0, 1, 2].map((id) => ({
    id,
    name: `P${String(id)}`,
    country: 'A',
    areaKm2: 10_000,
    lon: 0,
    lat: 0,
    desert: 0,
    mountain: 0,
    riverKm: 0,
    neighbours: [],
    seaNeighbours: [],
  })),
});
const pop = (over: Partial<NewPop> = {}): NewPop => ({
  province: 0,
  culture: 1,
  religion: 2,
  job: Job.Farmer,
  size: 1000,
  wealth: 5,
  needsMet: 0.8,
  unrest: 0.1,
  ...over,
});

describe('createState', () => {
  test('starts at day 0 with every province unowned and no pops', () => {
    const s = createState(map, 3500);
    expect(s.day).toBe(0);
    expect(Array.from(s.provinces.ownerId)).toEqual([NO_OWNER, NO_OWNER, NO_OWNER]);
    expect(s.pops.length).toBe(0);
  });
});

describe('PopStore', () => {
  test('adds pops with sequential ids and stores every field', () => {
    const pops = createPopStore();
    expect(addPop(pops, pop())).toBe(0);
    expect(addPop(pops, pop({ province: 2, job: Job.Priest, size: 42.5 }))).toBe(1);
    expect(pops.province[1]).toBe(2);
    expect(pops.job[1]).toBe(Job.Priest);
    expect(pops.size[1]).toBe(42.5);
    expect(pops.needsMet[0]).toBe(0.8);
  });

  test('reuses freed ids last-in first-out and zeroes dead slots', () => {
    const pops = createPopStore();
    for (let i = 0; i < 4; i++) addPop(pops, pop());
    removePop(pops, 1);
    removePop(pops, 3);
    expect(pops.alive[1]).toBe(0);
    expect(pops.size[1]).toBe(0);
    expect(addPop(pops, pop())).toBe(3);
    expect(addPop(pops, pop())).toBe(1);
    expect(addPop(pops, pop())).toBe(4);
  });

  test('grows beyond its capacity and keeps existing pops', () => {
    const pops = createPopStore(2);
    for (let i = 0; i < 100; i++) addPop(pops, pop({ size: i }));
    expect(pops.length).toBe(100);
    expect(pops.alive.length).toBeGreaterThanOrEqual(100);
    expect(pops.size[0]).toBe(0);
    expect(pops.size[99]).toBe(99);
  });

  test('removing a dead or unknown pop throws', () => {
    const pops = createPopStore();
    addPop(pops, pop());
    removePop(pops, 0);
    expect(() => {
      removePop(pops, 0);
    }).toThrow();
    expect(() => {
      removePop(pops, 5);
    }).toThrow();
  });
});

describe('hashState', () => {
  const build = (capacity?: number) => {
    const s = createState(map, 3500);
    if (capacity !== undefined) s.pops = createPopStore(capacity);
    addPop(s.pops, pop());
    addPop(s.pops, pop({ province: 1 }));
    return s;
  };

  test('same inputs → same hash, regardless of array capacity', () => {
    expect(hashState(build())).toBe(hashState(build()));
    expect(hashState(build(2))).toBe(hashState(build(4096)));
  });

  test('changes when any part of the state changes', () => {
    const base = hashState(build());
    const mutations: ((s: ReturnType<typeof build>) => void)[] = [
      (s) => {
        s.day = 1;
      },
      (s) => {
        nextU32(s.rng);
      },
      (s) => {
        s.provinces.ownerId[2] = 0;
      },
      (s) => {
        s.pops.size[1] = 1000.0000001;
      },
      (s) => {
        s.pops.unrest[0] = 0.2;
      },
      (s) => {
        removePop(s.pops, 1);
      },
      (s) => {
        s.commandLog.push({ day: 0, command: { type: 'noop' } });
      },
    ];
    for (const mutate of mutations) {
      const s = build();
      mutate(s);
      expect(hashState(s)).not.toBe(base);
    }
  });
});
