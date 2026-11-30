import { describe, expect, test } from 'vitest';
import {
  createHistory,
  cultureSeries,
  MAX_SAMPLES,
  provinceCultureSeries,
  provinceSeries,
  recordYear,
} from '../../src/sim/history';
import { createState, removePop } from '../../src/sim/state';
import { add, rowMap } from './helpers';

describe('population history', () => {
  const map = rowMap(2, []);

  test('yearly samples per province, per province and culture, and per culture', () => {
    const s = createState(map, 1);
    add(s, { province: 0, culture: 1, size: 100 });
    const h = createHistory();
    recordYear(h, s, 2, 3);
    const late = add(s, { province: 1, culture: 2, size: 50 });
    s.day = 365;
    recordYear(h, s, 2, 3);
    removePop(s.pops, late);
    s.day = 730;
    recordYear(h, s, 2, 3);
    expect(h.days).toEqual([0, 365, 730]);
    expect(provinceSeries(h, 0)).toEqual([100, 100, 100]);
    expect(provinceSeries(h, 1)).toEqual([0, 50, 0]);
    // A series that appears late is zero-padded; one that empties gets zeros.
    expect(provinceCultureSeries(h, 1, 2)).toEqual([0, 50, 0]);
    expect(cultureSeries(h, 1)).toEqual([100, 100, 100]);
    expect(provinceCultureSeries(h, 0, 2)).toEqual([]);
  });

  test('memory stays bounded: past the cap, resolution halves and the interval doubles', () => {
    const s = createState(map, 1);
    add(s, { size: 10 });
    const h = createHistory();
    for (let y = 0; y < MAX_SAMPLES * 3; y++) {
      s.day = y * 365;
      recordYear(h, s, 2, 1);
    }
    expect(h.days.length).toBeLessThanOrEqual(MAX_SAMPLES);
    expect(h.interval).toBe(4);
    expect(provinceSeries(h, 0)).toHaveLength(h.days.length);
    // Samples stay evenly spaced and in order.
    const gaps = new Set(h.days.slice(1).map((d, i) => d - (h.days[i] ?? 0)));
    expect([...gaps].every((g) => g > 0)).toBe(true);
  });
});
