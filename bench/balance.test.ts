/**
 * Balance check (M6, D40): a 200-year run from the real start, as the app plays it, must stay sane
 * and keep its history lively. Slow (about a minute), so it lives with the benchmarks.
 */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loadContent } from '../src/sim/content';
import { parseMap } from '../src/sim/map';
import { foundPolities } from '../src/sim/polities';
import { populate } from '../src/sim/setup';
import { createState, Job, NO_OWNER, type SimEvent } from '../src/sim/state';
import { createSystems } from '../src/sim/systems';
import { tick } from '../src/sim/tick';

const YEARS = 200;

function count(events: readonly SimEvent[], type: SimEvent['type'], fromYear: number): number {
  let n = 0;
  for (const e of events) if (e.type === type && e.day >= fromYear * 365) n++;
  return n;
}

test(`${String(YEARS)}-year run stays sane and lively`, () => {
  const map = parseMap(JSON.parse(readFileSync('public/map/provinces.json', 'utf8')));
  const content = loadContent();
  const s = createState(map, 1);
  populate(s, map, content);
  foundPolities(s, map, content);
  const starting = s.polities.name.length;
  const { systems } = createSystems(content);
  let herdersAt100 = 0;
  for (let y = 0; y < YEARS; y++) {
    for (let d = 0; d < 365; d++) tick(s, map, systems);
    if (y + 1 === 100) {
      let total = 0;
      let herders = 0;
      for (const list of s.pops.byProvince) {
        for (const id of list) {
          const size = s.pops.size[id] ?? 0;
          total += size;
          if (s.pops.job[id] === Job.Herder) herders += size;
        }
      }
      herdersAt100 = herders / total;
    }
  }

  for (const list of s.pops.byProvince) {
    for (const id of list) {
      const size = s.pops.size[id] ?? 0;
      expect(Number.isFinite(size) && size >= 0).toBe(true);
    }
  }
  const provinces = new Map<number, number>();
  for (const o of s.provinces.ownerId) {
    if (o !== NO_OWNER) provinces.set(o, (provinces.get(o) ?? 0) + 1);
  }
  let largest = 0;
  for (const n of provinces.values()) largest = Math.max(largest, n);
  let deadTreasury = 0;
  for (let i = 0; i < s.polities.treasury.length; i++) {
    if (!provinces.has(i)) deadTreasury += s.polities.treasury[i] ?? 0;
  }
  const stats = {
    famines: count(s.events, 'famine', 100),
    raidsPerYear: count(s.events, 'raid', 0) / YEARS,
    created: s.polities.name.length,
    alive: provinces.size,
    largest,
    herdersAt100,
  };
  console.log('balance', stats);

  expect(deadTreasury).toBe(0);
  // Bad harvests still bite late on: at least 15 famines per 25 years after year 100.
  expect(stats.famines).toBeGreaterThanOrEqual((15 * (YEARS - 100)) / 25);
  // The chronicle isn't flooded with raids.
  expect(stats.raidsPerYear).toBeLessThanOrEqual(2);
  // Nations last: at most one new polity a year on average, and some grow large.
  expect(stats.created - starting).toBeLessThanOrEqual(YEARS);
  expect(stats.largest).toBeGreaterThanOrEqual(25);
  // Herding doesn't collapse into farming within a century.
  expect(stats.herdersAt100).toBeGreaterThanOrEqual(0.11);
}, 300_000);
