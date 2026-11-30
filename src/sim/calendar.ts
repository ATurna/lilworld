/**
 * Sim calendar (D12, D17): 365-day years with real month lengths, no leap years.
 * Day 0 = 1 Jan 3500 BCE (D5). Years are historical: …, 2 BCE, 1 BCE, 1 CE, … (no year 0).
 */

export const DAYS_PER_YEAR = 365;
/** 1 Jan 3000 BCE: the game pauses for the era summary (D5). */
export const ERA_END_DAY = 500 * DAYS_PER_YEAR;
export const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;
/** First day of each month within the year (0-based). */
const MONTH_START: number[] = [];
for (let m = 0, start = 0; m < MONTH_DAYS.length; start += MONTH_DAYS[m] ?? 0, m++) {
  MONTH_START.push(start);
}
/** Start year in astronomical numbering (1 BCE = 0, 3500 BCE = -3499). */
const START_YEAR_ASTRO = -3499;

export interface SimDate {
  /** Historical year: positive number with `era`; no year 0. */
  year: number;
  era: 'BCE' | 'CE';
  /** 1–12. */
  month: number;
  /** 1–31. */
  day: number;
}

export function dateOf(simDay: number): SimDate {
  const yearIndex = Math.floor(simDay / DAYS_PER_YEAR);
  const dayOfYear = simDay - yearIndex * DAYS_PER_YEAR;
  let month = 11;
  while ((MONTH_START[month] ?? 0) > dayOfYear) month--;
  const astro = START_YEAR_ASTRO + yearIndex;
  return {
    year: astro <= 0 ? 1 - astro : astro,
    era: astro <= 0 ? 'BCE' : 'CE',
    month: month + 1,
    day: dayOfYear - (MONTH_START[month] ?? 0) + 1,
  };
}

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** Display form (D12), e.g. "1 Jan 3500 BCE". */
export function formatDate(simDay: number): string {
  const d = dateOf(simDay);
  return `${String(d.day)} ${MONTH_NAMES[d.month - 1] ?? ''} ${String(d.year)} ${d.era}`;
}

export function isYearStart(simDay: number): boolean {
  return simDay % DAYS_PER_YEAR === 0;
}

export function isMonthStart(simDay: number): boolean {
  return MONTH_START.includes(simDay % DAYS_PER_YEAR);
}
