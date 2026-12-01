import { describe, expect, test } from 'vitest';
import { parseMap } from '../../src/sim/map';
import { int } from '../../src/sim/rng';
import { realContent as content } from './helpers';
import { deserializeState, SAVE_VERSION, serializeState } from '../../src/sim/save';
import {
  addPolity,
  addPop,
  PolityKind,
  createState,
  hashState,
  Job,
  removePop,
  type SimState,
} from '../../src/sim/state';
import { tick, type System } from '../../src/sim/tick';

const mapOf = (names: string[]) =>
  parseMap({
    provinces: names.map((name, id) => ({
      id,
      name,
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
const map = mapOf(['P0', 'P1', 'P2']);

/** Random walk on pop sizes and wealth, driven by the sim RNG. */
const noisy: System = {
  name: 'noisy',
  cadence: 'daily',
  run: (state) => {
    const id = int(state.rng, state.pops.length);
    state.pops.size[id] = (state.pops.size[id] ?? 0) + int(state.rng, 10);
    state.pops.wealth[id] = (state.pops.wealth[id] ?? 0) * 1.001 + 0.1;
  },
};

function build(seed = 42): SimState {
  const s = createState(map, seed);
  for (let i = 0; i < 4; i++) {
    addPop(s.pops, {
      province: i % 3,
      culture: i,
      religion: 7,
      job: Job.Farmer,
      size: 100 + i / 3,
      wealth: 0.1 * i,
      needsMet: 1,
      unrest: 0,
    });
  }
  removePop(s.pops, 1);
  removePop(s.pops, 3);
  addPolity(s.polities, {
    name: 'Uruk',
    kind: PolityKind.CityState,
    culture: 1,
    religion: 7,
    capital: 0,
  });
  const tribe = addPolity(s.polities, {
    name: 'Werkos',
    kind: PolityKind.Tribe,
    culture: 2,
    religion: 3,
    capital: 2,
  });
  s.polities.treasury[tribe] = 12.5;
  s.polities.techs[tribe] = 0b1000011111;
  s.polities.research[tribe] = 1234.5;
  s.provinces.ownerId[2] = tribe;
  s.events.push({ day: 0, type: 'revolt', province: 2, polity: 0, other: tribe });
  s.events.push({ day: 0, type: 'war', province: -1, polity: 0, other: tribe });
  s.events.push({ day: 0, type: 'famine', province: 1, polity: -1, other: -1 });
  s.events.push({ day: 0, type: 'invention', province: 2, polity: tribe, other: 9 });
  s.provinces.famine[1] = 1;
  s.provinces.emigrants[0] = 12.25;
  s.provinces.slaveImports[0] = -3.5;
  s.provinces.monuments[2] = 3;
  s.provinces.irrigation[1] = 5;
  s.events.push({ day: 0, type: 'monument', province: 2, polity: tribe, other: 3 });
  s.wars.push({
    attacker: 0,
    defender: tribe,
    startDay: 0,
    captures: 1,
    attackerWarriors: 10.5,
    defenderWarriors: -0,
  });
  return s;
}

const roundTrip = (s: SimState): SimState => deserializeState(serializeState(s), map, content);

describe('save/load', () => {
  test('round-trips exactly', () => {
    const s = build();
    for (let i = 0; i < 400; i++) tick(s, map, [noisy]);
    s.commandLog.push(
      { day: 3, command: { type: 'famine', province: 1 } },
      { day: 399, command: { type: 'plague', province: 2 } },
    );
    s.pops.unrest[0] = -0;
    const loaded = roundTrip(s);
    expect(hashState(loaded)).toBe(hashState(s));
    expect(serializeState(loaded)).toBe(serializeState(s));
    expect(Object.is(loaded.pops.unrest[0], -0)).toBe(true);
    expect(loaded.pops.free).toEqual([1, 3]);
  });

  test('a loaded game continues exactly like the original (10 years)', () => {
    const straight = build();
    for (let i = 0; i < 3650; i++) tick(straight, map, [noisy]);

    let resumed = build();
    for (let i = 0; i < 1234; i++) tick(resumed, map, [noisy]);
    resumed = roundTrip(resumed);
    for (let i = 1234; i < 3650; i++) tick(resumed, map, [noisy]);

    expect(hashState(resumed)).toBe(hashState(straight));
    expect(hashState(straight)).not.toBe(hashState(build(43)));
  });

  test('loaded pops can still be added (arrays have room to grow)', () => {
    const s = roundTrip(createState(map, 1));
    for (let i = 0; i < 100; i++) {
      addPop(s.pops, {
        province: 0,
        culture: 0,
        religion: 0,
        job: Job.Herder,
        size: 1,
        wealth: 0,
        needsMet: 1,
        unrest: 0,
      });
    }
    expect(s.pops.length).toBe(100);
  });

  test('rejects another map or version', () => {
    const json = serializeState(build());
    expect(() => deserializeState(json, mapOf(['P0', 'P1', 'X']), content)).toThrow(
      /different map/,
    );
    const old = { ...JSON.parse(json), version: SAVE_VERSION + 1 } as unknown;
    expect(() => deserializeState(JSON.stringify(old), map, content)).toThrow(/version/);
    expect(() => deserializeState('{', map, content)).toThrow(/JSON/);
  });

  test('rejects malformed fields', () => {
    const base = JSON.parse(serializeState(build())) as {
      day: number;
      rng: number[];
      ownerId: number[];
      polities: Record<string, unknown[]>;
      pops: Record<string, unknown>;
      commandLog: unknown[];
      events: Record<string, unknown>[];
      wars: Record<string, unknown>[];
    };
    type Save = typeof base;
    const cases: [(d: Save) => void, RegExp][] = [
      [(d) => (d.rng = [1, 2, 3]), /rng/],
      [(d) => (d.ownerId = [0, 0]), /ownerId/],
      [(d) => (d.ownerId = [0, 0, 2]), /no polity 2/],
      [(d) => (d.polities.kind = [0, 3]), /polities\.kind/],
      [(d) => (d.polities.name = ['Uruk']), /polities\.kind/],
      [(d) => (d.polities.capital = [0, 9]), /polities\.capital/],
      [(d) => (d.day = 1.5), /day/],
      [(d) => (d.polities.culture = [1, content.cultures.length]), /polities\.culture/],
      [(d) => (d.polities.religion = [content.religions.length, 3]), /polities\.religion/],
      [(d) => (d.pops.culture = [0, 0, content.cultures.length, 0]), /pops\.culture/],
      [(d) => (d.pops.religion = [0, 0, content.religions.length, 0]), /pops\.religion/],
      [(d) => (d.pops.province = [0, 0, 9, 0]), /pops\.province/],
      [(d) => (d.pops.size = [1, 2, 3]), /pops\.size/],
      [(d) => (d.pops.wealth = [1, null, 0, 0]), /pops\.wealth/],
      [(d) => (d.pops.free = [1]), /pops\.free/],
      [(d) => (d.pops.free = [0, 1]), /pops\.free/],
      [(d) => (d.pops.free = [1, 1]), /pops\.free/],
      [(d) => (d.commandLog = [{ day: 0, command: { type: 'nuke' } }]), /unknown command/],
      [(d) => (d.events = [{ ...d.events[0], type: 'party' }]), /events\[0\]: unknown type/],
      [(d) => (d.events = [{ ...d.events[0], other: 5 }]), /events\[0\]\.other/],
      [(d) => (d.events = [{ ...d.events[0], province: 3 }]), /events\[0\]\.province/],
      [(d) => (d.wars = [{ ...d.wars[0], defender: 2 }]), /wars\[0\]\.defender/],
      [(d) => ((d as unknown as { famine: number[] }).famine = [0, 2, 0]), /famine/],
      [(d) => ((d as unknown as { emigrants: number[] }).emigrants = [0]), /emigrants/],
      [(d) => (d.wars = [{ ...d.wars[0], attackerWarriors: 'x' }]), /wars\[0\] warriors/],
      [
        (d) => (d.commandLog = [{ day: 5, command: { type: 'famine', province: 0 } }]),
        /commandLog/,
      ],
      [
        (d) => (d.commandLog = [{ day: 0, command: { type: 'famine', province: 3 } }]),
        /command\.province/,
      ],
      [
        (d) => ((d as unknown as { plagueUntil: number[] }).plagueUntil = [0, -1, 0]),
        /plagueUntil/,
      ],
    ];
    for (const [mutate, error] of cases) {
      const d = structuredClone(base);
      mutate(d);
      expect(() => deserializeState(JSON.stringify(d), map, content)).toThrow(error);
    }
  });
});
