import { describe, expect, test } from 'vitest';
import { issueCommand, replay, type Command } from '../../src/sim/commands';
import { populate } from '../../src/sim/setup';
import { createState, hashState, type SimState } from '../../src/sim/state';
import { createSystems } from '../../src/sim/systems';
import { tick } from '../../src/sim/tick';
import { chain, realContent, rowMap } from './helpers';

const map = rowMap(4, chain(4));
const noop: Command = { type: 'noop' };

function fresh(): SimState {
  const s = createState(map, 11);
  populate(s, map, realContent);
  return s;
}

describe('command pipeline (D37)', () => {
  test('issuing logs the command with the current day', () => {
    const s = fresh();
    s.day = 42;
    issueCommand(s, map, noop);
    expect(s.commandLog).toEqual([{ day: 42, command: noop }]);
  });

  test('rejects an unknown command type', () => {
    const s = fresh();
    expect(() => {
      issueCommand(s, map, { type: 'nuke' } as unknown as Command);
    }).toThrow(/unknown command/);
    expect(s.commandLog).toEqual([]);
  });

  test('replaying a run’s command log from the same start gives the same state', () => {
    const live = fresh();
    const { systems } = createSystems(realContent);
    issueCommand(live, map, noop); // day 0, before the first tick
    for (let d = 0; d < 60; d++) {
      if (d === 31) issueCommand(live, map, noop);
      tick(live, map, systems);
    }
    issueCommand(live, map, noop); // on the end day itself

    const replayed = fresh();
    replay(replayed, map, createSystems(realContent).systems, live.commandLog, live.day);
    expect(replayed.day).toBe(live.day);
    expect(replayed.commandLog).toEqual(live.commandLog);
    expect(hashState(replayed)).toBe(hashState(live));
  });

  test('replay rejects a command dated before the start', () => {
    const s = fresh();
    s.day = 5;
    const { systems } = createSystems(realContent);
    expect(() => {
      replay(s, map, systems, [{ day: 2, command: noop }], 10);
    }).toThrow(/past/);
  });
});
