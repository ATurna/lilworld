/**
 * World demographics view (DESIGN §3, D14, D26): population across the map by culture, religion
 * and job, with yearly changes (the ledger summed over provinces) and charts. Same shape as a
 * region summary, so the side panel shows it. The 3000 BCE era summary will reuse it.
 */
import type { Content } from '../sim/content';
import { cultureSeries, provinceSeries, type History } from '../sim/history';
import { CAUSE_COUNT, Dim, ledgerKey, TOTAL_KEY, type Ledger } from '../sim/ledger';
import type { SimState } from '../sim/state';
import { makeRow, type RegionRow, type RegionSummary } from './region';

/** Cultures listed by name; the rest are summed in one line. */
export const WORLD_TOP_CULTURES = 10;

export function worldSummary(
  state: SimState,
  content: Content,
  ledger: Ledger,
  history: History,
  provinceCount: number,
): RegionSummary {
  const pops = state.pops;
  const sums = new Map<number, number>();
  let total = 0;
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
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
  /** Yearly trend per cause for a key, summed over all provinces. */
  const trend = (key: number): number[] => {
    const out = new Array<number>(CAUSE_COUNT).fill(0);
    for (const map of ledger.provinces) {
      const e = map.get(key);
      if (!e) continue;
      for (let c = 0; c < CAUSE_COUNT; c++) out[c] = (out[c] ?? 0) + (e.trend[c] ?? 0) * 12;
    }
    return out;
  };
  const rows = (dim: Dim, records: readonly { name: string; color: string }[]): RegionRow[] => {
    const out: RegionRow[] = [];
    records.forEach((r, id) => {
      const key = ledgerKey(dim, id);
      const people = sums.get(key) ?? 0;
      if (people >= 0.5) out.push(makeRow(key, r.name, r.color, people, trend(key)));
    });
    return out.sort((a, b) => b.people - a.people || a.key - b.key);
  };

  const cultures = rows(Dim.Culture, content.cultures);
  const shown = cultures.slice(0, WORLD_TOP_CULTURES);
  for (const c of shown) c.series = cultureSeries(history, c.key - ledgerKey(Dim.Culture, 0));
  const rest = cultures.slice(WORLD_TOP_CULTURES);

  const worldSeries = new Array<number>(history.days.length).fill(0);
  for (let p = 0; p < provinceCount; p++) {
    provinceSeries(history, p).forEach((v, i) => {
      worldSeries[i] = (worldSeries[i] ?? 0) + v;
    });
  }
  return {
    days: history.days,
    total: {
      ...makeRow(TOTAL_KEY, 'Population', '', total, trend(TOTAL_KEY)),
      series: worldSeries,
    },
    cultures: shown,
    ...(rest.length
      ? { otherCultures: { count: rest.length, people: rest.reduce((a, c) => a + c.people, 0) } }
      : {}),
    religions: rows(Dim.Religion, content.religions),
    jobs: rows(Dim.Job, content.jobs),
  };
}
