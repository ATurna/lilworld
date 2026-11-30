import { describe, expect, test } from 'vitest';
import { parseMap } from '../../src/sim/map';
import { nextU32 } from '../../src/sim/rng';
import {
  addPop,
  createPopStore,
  createState,
  findPop,
  hashState,
  indexPops,
  Job,
  movePeople,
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
    steppe: 0,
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
        s.commandLog.push({ day: 0, command: { type: 'famine', province: 0 } });
      },
      (s) => {
        s.provinces.godHarvest[0] = 0.3;
      },
      (s) => {
        s.provinces.godHarvestUntil[0] = 5;
      },
      (s) => {
        s.provinces.plagueUntil[0] = 5;
      },
      (s) => {
        s.provinces.immuneUntil[0] = 5;
      },
    ];
    for (const mutate of mutations) {
      const s = build();
      mutate(s);
      expect(hashState(s)).not.toBe(base);
    }
  });
});

describe('province index and moves', () => {
  test('byProvince lists live ids in ascending order, also after id reuse', () => {
    const pops = createPopStore();
    for (let i = 0; i < 4; i++) addPop(pops, pop({ province: i % 2, culture: i }));
    removePop(pops, 0);
    addPop(pops, pop({ province: 1, culture: 9 })); // reuses id 0
    expect(pops.byProvince).toEqual([[2], [0, 1, 3]]);
    const rebuilt = { ...pops, byProvince: [] as number[][] };
    indexPops(rebuilt);
    expect(rebuilt.byProvince).toEqual(pops.byProvince);
  });

  test('findPop matches the full key', () => {
    const pops = createPopStore();
    addPop(pops, pop({ province: 1, culture: 2, religion: 3, job: Job.Herder }));
    expect(findPop(pops, 1, 2, 3, Job.Herder)).toBe(0);
    expect(findPop(pops, 1, 2, 3, Job.Farmer)).toBe(-1);
    expect(findPop(pops, 7, 2, 3, Job.Herder)).toBe(-1);
  });

  test('movePeople creates or merges the target and blends wealth and unrest', () => {
    const pops = createPopStore();
    const a = addPop(pops, pop({ size: 100, wealth: 10, unrest: 0.5 }));
    const b = movePeople(pops, a, 40, 1, 1, 2, Job.Farmer);
    expect([pops.size[a], pops.size[b], pops.wealth[b]]).toEqual([60, 40, 10]);
    const c = addPop(pops, pop({ size: 60, culture: 5, wealth: 0, unrest: 0 }));
    expect(movePeople(pops, c, 20, 1, 1, 2, Job.Farmer)).toBe(b);
    expect(pops.size[b]).toBe(60);
    expect(pops.wealth[b]).toBeCloseTo((40 * 10) / 60);
    expect(pops.unrest[b]).toBeCloseTo((40 * 0.5) / 60);
  });

  test('the whole pop moves when under one person would stay behind', () => {
    const pops = createPopStore();
    const a = addPop(pops, pop({ size: 10.5 }));
    const b = movePeople(pops, a, 10, 1, 0, 0, Job.Farmer);
    expect(pops.alive[a]).toBe(0);
    expect(pops.size[b]).toBe(10.5);
    expect(pops.byProvince[0]).toEqual([]);
  });

  test('moving into its own key changes nothing', () => {
    const pops = createPopStore();
    const a = addPop(pops, pop({ size: 10 }));
    expect(movePeople(pops, a, 5, 0, 1, 2, Job.Farmer)).toBe(a);
    expect(pops.size[a]).toBe(10);
  });
});

test('movePeople respects the province pop cap; merging into an existing pop is always allowed', () => {
  const pops = createPopStore();
  const a = addPop(pops, pop({ province: 1, culture: 1, size: 10 }));
  addPop(pops, pop({ province: 1, culture: 2, size: 10 }));
  const src = addPop(pops, pop({ province: 0, culture: 3, size: 10 }));
  // Province 1 is full at 2 pops: a new culture-3 pop there would be a third.
  expect(movePeople(pops, src, 5, 1, 3, 2, Job.Farmer, 2)).toBe(src);
  expect(pops.size[src]).toBe(10);
  expect(movePeople(pops, src, 5, 1, 1, 2, Job.Farmer, 2)).toBe(a);
  expect(pops.size[a]).toBe(15);
});
