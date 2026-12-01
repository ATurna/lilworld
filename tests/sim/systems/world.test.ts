import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseMap } from '../../../src/sim/map';
import { deserializeState, serializeState } from '../../../src/sim/save';
import { foundPolities } from '../../../src/sim/polities';
import { populate } from '../../../src/sim/setup';
import { createState, hashState, type SimState } from '../../../src/sim/state';
import { createSystems } from '../../../src/sim/systems';
import { tick } from '../../../src/sim/tick';
import { people, realContent } from '../helpers';

const map = parseMap(JSON.parse(readFileSync('public/map/provinces.json', 'utf8')));

function world(seed: number): SimState {
  const s = createState(map, seed);
  populate(s, map, realContent);
  foundPolities(s, map, realContent);
  return s;
}

function run(s: SimState, days: number, systems = createSystems(realContent).systems): SimState {
  for (let d = 0; d < days; d++) tick(s, map, systems);
  return s;
}

/** Multi-year real-map runs; CI runs them beside the benches, so the 5 s default is too tight. */
const SLOW = { timeout: 30_000 };

describe('pop systems on the real map (D22, D29)', () => {
  const start = people(world(1));
  const after = run(world(1), 10 * 365);

  test('invariants hold after 10 years', () => {
    const p = after.pops;
    for (let id = 0; id < p.length; id++) {
      if (p.alive[id] !== 1) continue;
      for (const v of [p.size[id], p.wealth[id], p.needsMet[id], p.unrest[id]]) {
        expect(Number.isFinite(v)).toBe(true);
      }
      expect(p.size[id]).toBeGreaterThanOrEqual(1);
      expect(p.needsMet[id]).toBeGreaterThanOrEqual(0);
      expect(p.needsMet[id]).toBeLessThanOrEqual(1);
      expect(p.unrest[id]).toBeGreaterThanOrEqual(0);
      expect(p.unrest[id]).toBeLessThanOrEqual(1);
      expect(p.byProvince[p.province[id] ?? -1]).toContain(id);
    }
    for (const t of after.polities.treasury) expect(t).toBeGreaterThanOrEqual(0);
    // Borders move: wars and revolts happen within 10 years (D31, D32).
    expect(after.events.some((e) => e.type === 'capture')).toBe(true);
    expect(after.events.some((e) => e.type === 'revolt')).toBe(true);
  });

  test('population changes slowly and stays fed', () => {
    const now = people(after);
    expect(now).not.toBe(start);
    expect(Math.abs(now / start - 1)).toBeLessThan(0.05);
    // needsMet includes goods (≤ 0.2 of it, D29), so below 0.7 means real hunger.
    const hungry = people(after, (id) => (after.pops.needsMet[id] ?? 0) < 0.7);
    expect(hungry / now).toBeLessThan(0.02);
  });

  test('same seed → same world; different seed → different world', SLOW, () => {
    expect(hashState(run(world(1), 10 * 365))).toBe(hashState(after));
    expect(hashState(run(world(2), 10 * 365))).not.toBe(hashState(after));
  });

  test('a game saved and loaded mid-month continues exactly', SLOW, () => {
    const resumed = deserializeState(serializeState(run(world(1), 4 * 365 + 17)), map, realContent);
    expect(hashState(run(resumed, 6 * 365 - 17))).toBe(hashState(after));
  });
});
