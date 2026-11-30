import { describe, expect, test } from 'vitest';
import {
  Cause,
  closeMonth,
  createLedger,
  Dim,
  ledgerKey,
  recordMove,
  recordPop,
} from '../../src/sim/ledger';
import { createState, Job } from '../../src/sim/state';
import { formatChange, formatPeople, regionSummary } from '../../src/ui/region';
import { add, realContent, rowMap } from '../sim/helpers';

describe('region summary', () => {
  const map = rowMap(2, [[0, 1]]);
  const s = createState(map, 1);
  add(s, { culture: 2, religion: 1, job: Job.Farmer, size: 700 });
  add(s, { culture: 5, religion: 1, job: Job.Herder, size: 300 });
  const ledger = createLedger();
  recordPop(ledger, 0, 2, 1, Job.Farmer, Cause.Births, 10);
  recordPop(ledger, 0, 2, 1, Job.Farmer, Cause.Deaths, -8);
  recordMove(ledger, Cause.Assimilation, 1, 0, 5, 1, Job.Herder, 0, 2, 1, Job.Herder);
  closeMonth(ledger);
  const r = regionSummary(s, realContent, ledger, 0);

  test('rows by culture, religion and job, largest first, with data names and colours', () => {
    expect(r.total.people).toBe(1000);
    expect(r.cultures.map((c) => [c.name, c.people])).toEqual([
      [realContent.cultures[2]?.name, 700],
      [realContent.cultures[5]?.name, 300],
    ]);
    expect(r.cultures[0]?.color).toBe(realContent.cultures[2]?.color);
    expect(r.religions).toHaveLength(1);
    expect(r.jobs.map((j) => j.name)).toEqual(['Farmer', 'Herder']);
  });

  test('each row’s yearly change is the sum of its causes', () => {
    // Births 10 − deaths 8 per month → +24/yr in total; culture 2 also gains 1/month by assimilation.
    expect(r.total.yearly).toBeCloseTo(24);
    expect(r.total.causes).toEqual([
      { name: 'births', yearly: 120 },
      { name: 'deaths', yearly: -96 },
    ]);
    const main = r.cultures[0];
    expect(main?.yearly).toBeCloseTo(36);
    expect(main?.causes.find((c) => c.name === 'assimilation')?.yearly).toBeCloseTo(12);
    for (const row of [r.total, ...r.cultures, ...r.religions, ...r.jobs]) {
      expect(row.causes.reduce((a, c) => a + c.yearly, 0)).toBeCloseTo(row.yearly);
    }
    expect(ledger.provinces[0]?.has(ledgerKey(Dim.Job, Job.Farmer))).toBe(true);
  });

  test('empty province', () => {
    const e = regionSummary(s, realContent, ledger, 1);
    expect(e.total.people).toBe(0);
    expect(e.cultures).toEqual([]);
  });

  test('formatting', () => {
    expect(formatPeople(12345.6)).toBe('12,346');
    expect(formatChange(120.4)).toBe('+120/yr');
    expect(formatChange(-1234)).toBe('−1,234/yr');
    expect(formatChange(0.3)).toBe('±0/yr');
  });
});
