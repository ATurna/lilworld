import { describe, expect, test } from 'vitest';
import { parseMap } from '../../src/sim/map';
import { int } from '../../src/sim/rng';
import { addPop, createState, hashState, Job } from '../../src/sim/state';
import { tick, type Cadence, type System } from '../../src/sim/tick';

const map = parseMap({
  provinces: [0, 1].map((id) => ({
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
    neighbours: [1 - id],
    seaNeighbours: [],
  })),
});

const counter = (name: string, cadence: Cadence, log: string[]): System => ({
  name,
  cadence,
  run: () => {
    log.push(name);
  },
});

describe('tick (DESIGN §2)', () => {
  test('advances one day per tick', () => {
    const s = createState(map, 1);
    tick(s, map, []);
    tick(s, map, []);
    expect(s.day).toBe(2);
  });

  test('runs systems at their cadence over two years, first tick included', () => {
    const log: string[] = [];
    const systems = [
      counter('d', 'daily', log),
      counter('m', 'monthly', log),
      counter('y', 'yearly', log),
    ];
    const s = createState(map, 1);
    for (let i = 0; i < 730; i++) tick(s, map, systems);
    const count = (n: string): number => log.filter((x) => x === n).length;
    expect(count('d')).toBe(730);
    expect(count('m')).toBe(24);
    expect(count('y')).toBe(2);
    expect(log.slice(0, 3)).toEqual(['d', 'm', 'y']);
  });

  test('runs systems in list order', () => {
    const log: string[] = [];
    const s = createState(map, 1);
    tick(s, map, [counter('b', 'yearly', log), counter('a', 'daily', log)]);
    expect(log).toEqual(['b', 'a']);
  });

  test('determinism: same seed and systems → same state hash after 10 years', () => {
    // A test system that uses the RNG and mutates pops.
    const noisy: System = {
      name: 'noisy',
      cadence: 'daily',
      run: (state) => {
        const id = int(state.rng, state.pops.length);
        state.pops.size[id] = (state.pops.size[id] ?? 0) + int(state.rng, 10);
      },
    };
    const run = (seed: number): number => {
      const s = createState(map, seed);
      addPop(s.pops, {
        province: 0,
        culture: 0,
        religion: 0,
        job: Job.Farmer,
        size: 100,
        wealth: 0,
        needsMet: 1,
        unrest: 0,
      });
      addPop(s.pops, {
        province: 1,
        culture: 0,
        religion: 0,
        job: Job.Herder,
        size: 100,
        wealth: 0,
        needsMet: 1,
        unrest: 0,
      });
      for (let i = 0; i < 3650; i++) tick(s, map, [noisy]);
      return hashState(s);
    };
    expect(run(42)).toBe(run(42));
    expect(run(42)).not.toBe(run(43));
  });
});
