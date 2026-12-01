import { describe, expect, test } from 'vitest';
import { createHistory, recordYear } from '../../src/sim/history';
import { Cause, closeMonth, createLedger, recordMove, recordPop } from '../../src/sim/ledger';
import { createState, Job } from '../../src/sim/state';
import { WORLD_TOP_CULTURES, worldSummary } from '../../src/ui/world';
import { add, realContent, rowMap } from '../sim/helpers';

describe('world demographics', () => {
  const map = rowMap(2, [[0, 1]]);
  const s = createState(map, 1);
  // 12 cultures across two provinces: culture i has (i + 1) × 100 people.
  for (let c = 0; c < 12; c++)
    add(s, { province: c % 2, culture: c, religion: c % 3, size: (c + 1) * 100 });
  const ledger = createLedger();
  recordPop(ledger, 0, 0, 0, Job.Farmer, Cause.Births, 5);
  recordPop(ledger, 1, 1, 1, Job.Farmer, Cause.Births, 5);
  recordMove(ledger, Cause.Migration, 3, 0, 0, 0, Job.Farmer, 1, 0, 0, Job.Farmer);
  closeMonth(ledger);
  const history = createHistory();
  recordYear(history, s, 2, realContent.cultures.length);
  const w = worldSummary(s, realContent, ledger, history, 2);

  test('totals across all provinces, biggest first', () => {
    expect(w.total.people).toBe(7800);
    expect(w.cultures[0]?.name).toBe(realContent.cultures[11]?.name);
    expect(w.religions.reduce((a, r) => a + r.people, 0)).toBe(7800);
    expect(w.jobs.map((j) => j.name)).toEqual(['Farmer']);
  });

  test('lists the biggest cultures up front and keeps the rest, biggest first', () => {
    expect(w.cultures).toHaveLength(WORLD_TOP_CULTURES);
    expect(w.otherCultures?.map((c) => c.name)).toEqual([
      realContent.cultures[1]?.name,
      realContent.cultures[0]?.name,
    ]);
    expect(w.otherCultures?.map((c) => c.people)).toEqual([200, 100]);
    expect(w.otherCultures?.[1]?.series).toEqual([100]);
  });

  test('yearly changes sum the provinces; migration nets out across the map', () => {
    expect(w.total.yearly).toBeCloseTo(120);
    expect(w.total.causes).toEqual([{ name: 'births', yearly: 120 }]);
  });

  test('world chart is the sum of province series; culture charts are world totals', () => {
    expect(w.total.series).toEqual([7800]);
    expect(w.cultures[0]?.series).toEqual([1200]);
  });
});
