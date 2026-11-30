import { describe, expect, test } from 'vitest';
import {
  dateOf,
  DAYS_PER_YEAR,
  ERA_END_DAY,
  formatDate,
  isMonthStart,
  isYearStart,
  MONTH_DAYS,
} from '../../src/sim/calendar';

describe('calendar (D17)', () => {
  test('the era summary day is 1 Jan 3000 BCE (D5)', () => {
    expect(formatDate(ERA_END_DAY)).toBe('1 Jan 3000 BCE');
  });

  test('day 0 is 1 Jan 3500 BCE', () => {
    expect(dateOf(0)).toEqual({ year: 3500, era: 'BCE', month: 1, day: 1 });
  });

  test('months have real lengths and the year has 365 days', () => {
    expect(MONTH_DAYS.reduce((a, b) => a + b, 0)).toBe(DAYS_PER_YEAR);
    expect(dateOf(30)).toEqual({ year: 3500, era: 'BCE', month: 1, day: 31 });
    expect(dateOf(31)).toEqual({ year: 3500, era: 'BCE', month: 2, day: 1 });
    expect(dateOf(58)).toEqual({ year: 3500, era: 'BCE', month: 2, day: 28 });
    expect(dateOf(59)).toEqual({ year: 3500, era: 'BCE', month: 3, day: 1 });
    expect(dateOf(364)).toEqual({ year: 3500, era: 'BCE', month: 12, day: 31 });
  });

  test('BCE years count down; 1 BCE is followed by 1 CE (no year 0)', () => {
    expect(dateOf(365).year).toBe(3499);
    expect(dateOf(500 * 365)).toEqual({ year: 3000, era: 'BCE', month: 1, day: 1 });
    expect(dateOf(3499 * 365)).toEqual({ year: 1, era: 'BCE', month: 1, day: 1 });
    expect(dateOf(3500 * 365)).toEqual({ year: 1, era: 'CE', month: 1, day: 1 });
  });

  test('every day of a year maps to a valid, increasing date', () => {
    let prev = 0;
    for (let d = 0; d < DAYS_PER_YEAR; d++) {
      const { month, day } = dateOf(d);
      expect(day).toBeGreaterThanOrEqual(1);
      expect(day).toBeLessThanOrEqual(MONTH_DAYS[month - 1] ?? 0);
      const key = month * 100 + day;
      expect(key).toBeGreaterThan(prev);
      prev = key;
    }
  });

  test('month and year starts', () => {
    const starts = [];
    for (let d = 0; d < DAYS_PER_YEAR; d++) if (isMonthStart(d)) starts.push(dateOf(d).month);
    expect(starts).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(isYearStart(0)).toBe(true);
    expect(isYearStart(365)).toBe(true);
    expect(isYearStart(366)).toBe(false);
  });
});

describe('formatDate (D12)', () => {
  test('start date', () => {
    expect(formatDate(0)).toBe('1 Jan 3500 BCE');
  });

  test('month boundaries', () => {
    expect(formatDate(30)).toBe('31 Jan 3500 BCE');
    expect(formatDate(31)).toBe('1 Feb 3500 BCE');
    expect(formatDate(364)).toBe('31 Dec 3500 BCE');
  });

  test('era summary date', () => {
    expect(formatDate(500 * DAYS_PER_YEAR)).toBe('1 Jan 3000 BCE');
  });

  test('no year 0: 1 BCE is followed by 1 CE', () => {
    expect(formatDate(3500 * DAYS_PER_YEAR - 1)).toBe('31 Dec 1 BCE');
    expect(formatDate(3500 * DAYS_PER_YEAR)).toBe('1 Jan 1 CE');
  });

  test('later CE year', () => {
    expect(formatDate(4500 * DAYS_PER_YEAR + 59)).toBe('1 Mar 1001 CE');
  });
});
