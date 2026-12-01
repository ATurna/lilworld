/**
 * Sim benchmarks (CLAUDE.md: measure before optimising; D27). `npm run bench` runs only these;
 * `npm test` runs them too, as the M3 acceptance check: one sim year in < 2 s, even when every
 * province is at the pop cap.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { loadContent } from '../src/sim/content';
import { parseMap } from '../src/sim/map';
import { foundPolities } from '../src/sim/polities';
import { next } from '../src/sim/rng';
import { populate } from '../src/sim/setup';
import { addPop, createState, findPop, Job, type SimState } from '../src/sim/state';
import { createSystems } from '../src/sim/systems';
import { tick } from '../src/sim/tick';

const map = parseMap(JSON.parse(readFileSync('public/map/provinces.json', 'utf8')));
const content = loadContent();

function startingWorld(): SimState {
  const s = createState(map, 1);
  populate(s, map, content);
  // As the app does, so wars, treasury, tech and slavery are timed too (D40).
  foundPolities(s, map, content);
  return s;
}

/** Worst case: every inhabited province filled to the pop cap with random cultures, religions and jobs. */
function fullWorld(): SimState {
  const s = startingWorld();
  const cap = content.pops.maxPopsPerProvince;
  for (let p = 0; p < map.provinces.length; p++) {
    const list = s.pops.byProvince[p] ?? [];
    if (list.length === 0) continue;
    while (list.length < cap) {
      const culture = Math.floor(next(s.rng) * content.cultures.length);
      const religion = Math.floor(next(s.rng) * content.religions.length);
      const job = Math.floor(next(s.rng) * 7) as Job;
      if (findPop(s.pops, p, culture, religion, job) >= 0) continue;
      addPop(s.pops, {
        province: p,
        culture,
        religion,
        job,
        size: 50,
        wealth: 0,
        needsMet: 1,
        unrest: 0,
      });
    }
  }
  return s;
}

/** Milliseconds for one sim year (all systems, as in the app). */
function year(s: SimState): number {
  const { systems } = createSystems(content);
  const t = performance.now();
  for (let d = 0; d < 365; d++) tick(s, map, systems);
  return performance.now() - t;
}

function live(s: SimState): number {
  return s.pops.byProvince.reduce((n, l) => n + l.length, 0);
}

describe('one sim year (M3 target < 2 s)', () => {
  test('starting world', () => {
    const s = startingWorld();
    const pops = live(s);
    const ms = Math.min(year(s), year(s), year(s));
    console.log(`starting world: ${String(pops)} pops, ${ms.toFixed(0)} ms per sim year`);
    expect(ms).toBeLessThan(2000);
  });

  test('every province at the pop cap', () => {
    const s = fullWorld();
    const pops = live(s);
    const ms = year(s);
    console.log(`at the cap: ${String(pops)} pops, ${ms.toFixed(0)} ms per sim year`);
    expect(ms).toBeLessThan(2000);
    // The cap holds while the systems run.
    for (const list of s.pops.byProvince) {
      expect(list.length).toBeLessThanOrEqual(content.pops.maxPopsPerProvince);
    }
  }, 60_000);
});
