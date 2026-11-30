/**
 * Region panel data (DESIGN §3, D14, D24): a province's population by culture, religion and job,
 * each with its yearly change and the causes behind it. Pure; reads sim state and the ledger.
 */
import type { Content } from '../sim/content';
import { provinceCultureSeries, provinceSeries, type History } from '../sim/history';
import {
  CAUSE_COUNT,
  CAUSE_NAMES,
  Dim,
  ledgerKey,
  TOTAL_KEY,
  yearlyTrend,
  type Cause,
  type Ledger,
} from '../sim/ledger';
import type { SimState } from '../sim/state';

export interface RegionRow {
  /** Ledger key: identifies the row across refreshes. */
  key: number;
  name: string;
  /** "#rrggbb", or '' for the total. */
  color: string;
  people: number;
  /** Smoothed change per year, and its parts (only causes with a visible effect). */
  yearly: number;
  causes: { name: string; yearly: number }[];
  /** People per history sample, for the chart (total and cultures only). */
  series?: readonly number[];
}

export interface RegionSummary {
  /** Province economy as shares of need (D29); absent for the world view. */
  economy?: { harvest: number; food: number; goods: number };
  /** Sim day of each history sample. */
  days: readonly number[];
  total: RegionRow;
  /** Cultures left out of `cultures` (the world view lists only the biggest). */
  otherCultures?: { count: number; people: number };
  cultures: RegionRow[];
  religions: RegionRow[];
  jobs: RegionRow[];
}

export function regionSummary(
  state: SimState,
  content: Content,
  ledger: Ledger,
  history: History,
  province: number,
  economy?: { harvest: number; food: number; goods: number },
): RegionSummary {
  const pops = state.pops;
  const list = pops.byProvince[province] ?? [];
  const sums = new Map<number, number>();
  let total = 0;
  for (const id of list) {
    const size = pops.size[id] ?? 0;
    total += size;
    for (const key of [
      ledgerKey(Dim.Culture, pops.culture[id] ?? 0),
      ledgerKey(Dim.Religion, pops.religion[id] ?? 0),
      ledgerKey(Dim.Job, pops.job[id] ?? 0),
    ]) {
      sums.set(key, (sums.get(key) ?? 0) + size);
    }
  }
  const row = (key: number, name: string, color: string, people: number): RegionRow =>
    makeRow(key, name, color, people, yearlyTrend(ledger, province, key));
  const rows = (dim: Dim, records: readonly { name: string; color: string }[]): RegionRow[] => {
    const out: RegionRow[] = [];
    records.forEach((r, id) => {
      const key = ledgerKey(dim, id);
      const people = sums.get(key) ?? 0;
      if (people >= 0.5) out.push(row(key, r.name, r.color, people));
    });
    return out.sort((a, b) => b.people - a.people || a.key - b.key);
  };
  const cultures = rows(Dim.Culture, content.cultures);
  for (const c of cultures)
    c.series = provinceCultureSeries(history, province, c.key - ledgerKey(Dim.Culture, 0));
  return {
    ...(economy ? { economy } : {}),
    days: history.days,
    total: {
      ...row(TOTAL_KEY, 'Population', '', total),
      series: provinceSeries(history, province),
    },
    cultures,
    religions: rows(Dim.Religion, content.religions),
    jobs: rows(Dim.Job, content.jobs),
  };
}

/** A row from its yearly trend per cause; only causes with a visible effect are listed. */
export function makeRow(
  key: number,
  name: string,
  color: string,
  people: number,
  trend: readonly number[],
): RegionRow {
  const causes: RegionRow['causes'] = [];
  let yearly = 0;
  for (let c = 0; c < CAUSE_COUNT; c++) {
    const v = trend[c] ?? 0;
    yearly += v;
    if (Math.abs(v) >= 0.5) causes.push({ name: CAUSE_NAMES[c as Cause], yearly: v });
  }
  return { key, name, color, people, yearly, causes };
}

/** "12,345". */
export function formatPeople(n: number): string {
  return Math.round(n).toLocaleString('en');
}

/** "+120/yr", "−35/yr", "±0/yr" (true minus sign). */
export function formatChange(perYear: number): string {
  const r = Math.round(perYear);
  if (r === 0) return '±0/yr';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toLocaleString('en')}/yr`;
}
