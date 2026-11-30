import { describe, expect, test } from 'vitest';
import { chartPoint, chartScale, linePath } from '../../src/ui/chart';

describe('line chart geometry', () => {
  test('scale pads the data range and never goes below zero', () => {
    const s = chartScale([100, 200]);
    expect(s.min).toBeLessThan(100);
    expect(s.min).toBeGreaterThanOrEqual(0);
    expect(s.max).toBeGreaterThan(200);
    expect(chartScale([5, 5])).toEqual({ min: 4, max: 6 });
    expect(chartScale([])).toEqual({ min: 0, max: 1 });
  });

  test('first sample on the left, last on the right; higher values are higher up', () => {
    const s = chartScale([0, 10]);
    const [x0, y0] = chartPoint(0, 2, 0, s);
    const [x1, y1] = chartPoint(1, 2, 10, s);
    expect(x0).toBe(0);
    expect(x1).toBeGreaterThan(x0);
    expect(y1).toBeLessThan(y0);
  });

  test('path has one segment per sample', () => {
    expect(linePath([1, 2, 3], chartScale([1, 2, 3])).match(/[ML]/g)).toEqual(['M', 'L', 'L']);
  });
});
