import { describe, expect, test } from 'vitest';
import { issueCommand, replay, type Command } from '../../src/sim/commands';
import { Cause, TOTAL_KEY } from '../../src/sim/ledger';
import { populate } from '../../src/sim/setup';
import {
  addPolity,
  createState,
  hashState,
  Job,
  NO_OWNER,
  PolityKind,
  type SimState,
} from '../../src/sim/state';
import { createSystems } from '../../src/sim/systems';
import { createPopContext } from '../../src/sim/systems/context';
import { godHarvestFactor } from '../../src/sim/systems/harvest';
import { tick } from '../../src/sim/tick';
import { add, chain, people, realContent, rowMap } from './helpers';

const map = rowMap(4, chain(4));
const G = realContent.pops.god;
const famine: Command = { type: 'famine', province: 1 };

function fresh(seed = 11): SimState {
  const s = createState(map, seed);
  populate(s, map, realContent);
  return s;
}

/** `fresh`, with one polity owning every province (so unrest has an owner to resent). */
function owned(seed = 11): SimState {
  const s = fresh(seed);
  addPolity(s.polities, {
    name: 'Uruk',
    kind: PolityKind.CityState,
    culture: s.pops.culture[s.pops.byProvince[1]?.[0] ?? 0] ?? 0,
    religion: s.pops.religion[s.pops.byProvince[1]?.[0] ?? 0] ?? 0,
    capital: 0,
  });
  s.provinces.ownerId.fill(0);
  return s;
}

function avgUnrest(s: SimState, p: number): number {
  let people = 0;
  let unrest = 0;
  for (const id of s.pops.byProvince[p] ?? []) {
    people += s.pops.size[id] ?? 0;
    unrest += (s.pops.size[id] ?? 0) * (s.pops.unrest[id] ?? 0);
  }
  return unrest / people;
}

describe('command pipeline (D37)', () => {
  test('issuing logs the command with the current day', () => {
    const s = fresh();
    s.day = 42;
    issueCommand(s, map, createPopContext(realContent), famine);
    expect(s.commandLog).toEqual([{ day: 42, command: famine }]);
  });

  test('rejects an unknown command type or province', () => {
    const s = fresh();
    const ctx = createPopContext(realContent);
    expect(() => {
      issueCommand(s, map, ctx, { type: 'nuke', province: 0 } as unknown as Command);
    }).toThrow(/unknown command/);
    for (const province of [-1, 4, 1.5]) {
      expect(() => {
        issueCommand(s, map, ctx, { type: 'famine', province });
      }).toThrow(/no province/);
    }
    expect(s.commandLog).toEqual([]);
  });

  test('replaying a run’s command log from the same start gives the same state', () => {
    const live = owned();
    const sim = createSystems(realContent);
    issueCommand(live, map, sim.context, famine); // day 0, before the first tick
    for (let d = 0; d < 400; d++) {
      if (d === 31) issueCommand(live, map, sim.context, { type: 'plague', province: 0 });
      if (d === 62) issueCommand(live, map, sim.context, { type: 'migrationWave', province: 2 });
      if (d === 93) issueCommand(live, map, sim.context, { type: 'inciteRevolt', province: 3 });
      if (d === 124) issueCommand(live, map, sim.context, { type: 'bumper', province: 3 });
      tick(live, map, sim.systems);
    }
    issueCommand(live, map, sim.context, famine); // on the end day itself

    const replayed = owned();
    replay(replayed, map, createSystems(realContent), live.commandLog, live.day);
    expect(replayed.day).toBe(live.day);
    expect(replayed.commandLog).toEqual(live.commandLog);
    expect(hashState(replayed)).toBe(hashState(live));
  });

  test('replay rejects a command dated before the start', () => {
    const s = fresh();
    s.day = 5;
    expect(() => {
      replay(s, map, createSystems(realContent), [{ day: 2, command: famine }], 10);
    }).toThrow(/past/);
  });
});

describe('god tools (M5)', () => {
  test('famine in a province raises migration and unrest in the following months', () => {
    const run = (withFamine: boolean) => {
      const s = owned();
      const sim = createSystems(realContent);
      if (withFamine) issueCommand(s, map, sim.context, famine);
      while (s.day < 120) tick(s, map, sim.systems);
      return { emigrants: s.provinces.emigrants[1] ?? 0, unrest: avgUnrest(s, 1) };
    };
    const calm = run(false);
    const hungry = run(true);
    expect(hungry.emigrants).toBeGreaterThan(calm.emigrants * 2);
    expect(hungry.emigrants).toBeGreaterThan(5);
    expect(hungry.unrest).toBeGreaterThan(calm.unrest + 0.05);
  });

  test('famine and bumper set the harvest factor for harvestDays', () => {
    const s = fresh();
    s.day = 100;
    const ctx = createPopContext(realContent);
    issueCommand(s, map, ctx, famine);
    issueCommand(s, map, ctx, { type: 'bumper', province: 2 });
    expect(godHarvestFactor(s, 1)).toBe(G.famineHarvest);
    expect(godHarvestFactor(s, 2)).toBe(G.bumperHarvest);
    expect(godHarvestFactor(s, 0)).toBe(1);
    s.day = 100 + G.harvestDays;
    expect(godHarvestFactor(s, 1)).toBe(1);
  });

  test('a bumper harvest raises a province’s food', () => {
    const food = (bumper: boolean) => {
      const s = fresh();
      const sim = createSystems(realContent);
      if (bumper) issueCommand(s, map, sim.context, { type: 'bumper', province: 1 });
      tick(s, map, sim.systems);
      return sim.economy.foodRatio[1] ?? 0;
    };
    expect(food(true)).toBeGreaterThan(food(false) * 1.2);
  });

  test('a migration wave sends waveShare of the free people to neighbours', () => {
    const s = createState(map, 3);
    add(s, { province: 1, size: 10_000 });
    add(s, { province: 1, job: Job.Slave, size: 1000 });
    const ctx = createPopContext(realContent);
    issueCommand(s, map, ctx, { type: 'migrationWave', province: 1 });
    expect(people(s, (id) => s.pops.province[id] === 1)).toBe(11_000 - 10_000 * G.waveShare);
    expect(people(s, (id) => s.pops.job[id] === Job.Slave)).toBe(1000);
    expect(s.provinces.emigrants[1]).toBe(10_000 * G.waveShare);
    expect(ctx.ledger.provinces[1]?.get(TOTAL_KEY)?.current[Cause.Migration]).toBe(-3000);
  });

  test('incite revolt makes the province rise at once; unowned land is untouched', () => {
    const s = owned();
    issueCommand(s, map, createPopContext(realContent), { type: 'inciteRevolt', province: 1 });
    expect(s.events).toEqual([
      expect.objectContaining({ type: 'revolt', province: 1, polity: 0, day: 0 }),
    ]);

    const wild = fresh();
    wild.provinces.ownerId.fill(NO_OWNER);
    const before = hashState(wild);
    issueCommand(wild, map, createPopContext(realContent), { type: 'inciteRevolt', province: 1 });
    wild.commandLog.length = 0;
    expect(hashState(wild)).toBe(before);
  });
});
