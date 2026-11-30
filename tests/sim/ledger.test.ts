import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  Cause,
  CAUSE_COUNT,
  closeMonth,
  createLedger,
  Dim,
  ledgerKey,
  recordMove,
  recordPop,
  TOTAL_KEY,
  yearlyTrend,
} from '../../src/sim/ledger';
import { parseMap } from '../../src/sim/map';
import { populate } from '../../src/sim/setup';
import { createState, type SimState } from '../../src/sim/state';
import { createSystems } from '../../src/sim/systems';
import { tick } from '../../src/sim/tick';
import { realContent } from './helpers';

describe('ledger bookkeeping', () => {
  test('a move records only the dimensions that change', () => {
    const l = createLedger();
    // Job change in province 0: farmer (0) → herder (1), same culture 3 and religion 2.
    recordMove(l, Cause.JobChange, 10, 0, 3, 2, 0, 0, 3, 2, 1);
    closeMonth(l);
    const map = l.provinces[0];
    expect(map?.has(TOTAL_KEY)).toBe(false);
    expect(map?.has(ledgerKey(Dim.Culture, 3))).toBe(false);
    expect(map?.get(ledgerKey(Dim.Job, 0))?.last[Cause.JobChange]).toBe(-10);
    expect(map?.get(ledgerKey(Dim.Job, 1))?.last[Cause.JobChange]).toBe(10);
  });

  test('migration records every dimension in both provinces', () => {
    const l = createLedger();
    recordMove(l, Cause.Migration, 5, 0, 3, 2, 0, 1, 3, 2, 0);
    closeMonth(l);
    for (const key of [
      TOTAL_KEY,
      ledgerKey(Dim.Culture, 3),
      ledgerKey(Dim.Religion, 2),
      ledgerKey(Dim.Job, 0),
    ]) {
      expect(l.provinces[0]?.get(key)?.last[Cause.Migration]).toBe(-5);
      expect(l.provinces[1]?.get(key)?.last[Cause.Migration]).toBe(5);
    }
  });

  test('the trend starts at the first month and then averages about a year', () => {
    const l = createLedger();
    recordPop(l, 0, 0, 0, 0, Cause.Births, 10);
    closeMonth(l);
    expect(yearlyTrend(l, 0, TOTAL_KEY)[Cause.Births]).toBeCloseTo(120);
    for (let m = 0; m < 24; m++) closeMonth(l);
    expect(yearlyTrend(l, 0, TOTAL_KEY)[Cause.Births]).toBeLessThan(120);
    expect(yearlyTrend(l, 7, TOTAL_KEY)).toEqual(new Array(CAUSE_COUNT).fill(0));
  });
});

/** People per ledger key in each province. */
function tally(s: SimState): Map<number, number>[] {
  const out = s.pops.byProvince.map(() => new Map<number, number>());
  for (let id = 0; id < s.pops.length; id++) {
    if (s.pops.alive[id] !== 1) continue;
    const m = out[s.pops.province[id] ?? 0];
    if (!m) continue;
    const size = s.pops.size[id] ?? 0;
    for (const key of [
      TOTAL_KEY,
      ledgerKey(Dim.Culture, s.pops.culture[id] ?? 0),
      ledgerKey(Dim.Religion, s.pops.religion[id] ?? 0),
      ledgerKey(Dim.Job, s.pops.job[id] ?? 0),
    ]) {
      m.set(key, (m.get(key) ?? 0) + size);
    }
  }
  return out;
}

describe('every explanation adds up to its change (M3 acceptance, D14)', () => {
  test('real map: for every province and key, last month’s causes sum to the actual change', () => {
    const map = parseMap(JSON.parse(readFileSync('public/map/provinces.json', 'utf8')));
    const s = createState(map, 3);
    populate(s, map, realContent);
    const { systems, ledger } = createSystems(realContent);
    // Run a year, then check the month that starts on the next tick.
    for (let d = 0; d < 365; d++) tick(s, map, systems);
    while (s.day % 365 !== 31) tick(s, map, systems); // stop just before 1 Feb
    const before = tally(s);
    tick(s, map, systems); // 1 Feb: all monthly systems run, the ledger closes the month
    const after = tally(s);
    let checked = 0;
    for (let p = 0; p < map.provinces.length; p++) {
      const keys = new Set([...(before[p]?.keys() ?? []), ...(after[p]?.keys() ?? [])]);
      for (const key of keys) {
        const change = (after[p]?.get(key) ?? 0) - (before[p]?.get(key) ?? 0);
        const last = ledger.provinces[p]?.get(key)?.last;
        const explained = last ? last.reduce((a, b) => a + b, 0) : 0;
        expect(explained, `province ${String(p)} key ${String(key)}`).toBeCloseTo(change, 6);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });
});
