/**
 * Change ledger (D14, D24): why each number in a province is changing. Systems record every
 * change by cause; the region panel reads it. UI data only: no sim logic reads it, so it is not
 * saved or hashed (after a load it starts empty and fills within a month).
 *
 * Per province, one entry per key (the total, or one culture/religion/job) holds a delta per cause
 * for the current month, the last full month, and a smoothed monthly trend. Because the trend is
 * a weighted sum of months, its causes always add up to its total.
 */

export const Cause = {
  Births: 0,
  Deaths: 1,
  Migration: 2,
  Assimilation: 3,
  Conversion: 4,
  JobChange: 5,
  Revolt: 6,
  War: 7,
  Enslaved: 8,
  Unpaid: 9,
  SlaveTrade: 10,
  Freed: 11,
  Plague: 12,
} as const;
export type Cause = (typeof Cause)[keyof typeof Cause];
export const CAUSE_COUNT = 13;
export const CAUSE_NAMES: Record<Cause, string> = {
  [Cause.Births]: 'births',
  [Cause.Deaths]: 'deaths',
  [Cause.Migration]: 'migration',
  [Cause.Assimilation]: 'assimilation',
  [Cause.Conversion]: 'conversion',
  [Cause.JobChange]: 'job change',
  [Cause.Revolt]: 'crushed revolt',
  [Cause.War]: 'war',
  [Cause.Enslaved]: 'enslaved',
  [Cause.Unpaid]: 'unpaid warriors',
  [Cause.SlaveTrade]: 'slave trade',
  [Cause.Freed]: 'freed',
  [Cause.Plague]: 'plague',
};

export const Dim = { Total: 0, Culture: 1, Religion: 2, Job: 3 } as const;
export type Dim = (typeof Dim)[keyof typeof Dim];

/** Ledger key for a dimension value (the total has a single key). */
export function ledgerKey(dim: Dim, id: number): number {
  return dim * 0x10000 + id;
}
export const TOTAL_KEY = ledgerKey(Dim.Total, 0);

export interface LedgerEntry {
  /** Deltas per cause, indexed by Cause. */
  current: Float64Array;
  last: Float64Array;
  /** Smoothed monthly deltas per cause. */
  trend: Float64Array;
}

export interface Ledger {
  /** Per province: entries by key. Lookups only; never iterated by sim logic. */
  provinces: Map<number, LedgerEntry>[];
  /** Months closed so far (for the start-up weighting of the trend). */
  months: number;
}

/** Months the trend averages over, roughly. */
const TREND_MONTHS = 12;

export function createLedger(): Ledger {
  return { provinces: [], months: 0 };
}

export function resetLedger(ledger: Ledger): void {
  ledger.provinces = [];
  ledger.months = 0;
}

function entry(ledger: Ledger, province: number, key: number): LedgerEntry {
  while (ledger.provinces.length <= province) ledger.provinces.push(new Map());
  const map = ledger.provinces[province] ?? new Map<number, LedgerEntry>();
  let e = map.get(key);
  if (!e) {
    e = {
      current: new Float64Array(CAUSE_COUNT),
      last: new Float64Array(CAUSE_COUNT),
      trend: new Float64Array(CAUSE_COUNT),
    };
    map.set(key, e);
  }
  return e;
}

function add(ledger: Ledger, province: number, key: number, cause: Cause, delta: number): void {
  const e = entry(ledger, province, key);
  e.current[cause] = (e.current[cause] ?? 0) + delta;
}

/** Records a change of `delta` people of a pop with this key, in every dimension. */
export function recordPop(
  ledger: Ledger,
  province: number,
  culture: number,
  religion: number,
  job: number,
  cause: Cause,
  delta: number,
): void {
  add(ledger, province, TOTAL_KEY, cause, delta);
  add(ledger, province, ledgerKey(Dim.Culture, culture), cause, delta);
  add(ledger, province, ledgerKey(Dim.Religion, religion), cause, delta);
  add(ledger, province, ledgerKey(Dim.Job, job), cause, delta);
}

/**
 * Records `amount` people moving from one pop key (province f, culture fc, religion fr, job fj) to
 * another. Only dimensions that differ are recorded (a job change doesn't touch culture), so
 * nothing shows up as a meaningless "+x −x".
 */
export function recordMove(
  ledger: Ledger,
  cause: Cause,
  amount: number,
  f: number,
  fc: number,
  fr: number,
  fj: number,
  t: number,
  tc: number,
  tr: number,
  tj: number,
): void {
  const moved = f !== t;
  if (moved) {
    add(ledger, f, TOTAL_KEY, cause, -amount);
    add(ledger, t, TOTAL_KEY, cause, amount);
  }
  recordDim(ledger, cause, amount, moved, f, t, Dim.Culture, fc, tc);
  recordDim(ledger, cause, amount, moved, f, t, Dim.Religion, fr, tr);
  recordDim(ledger, cause, amount, moved, f, t, Dim.Job, fj, tj);
}

function recordDim(
  ledger: Ledger,
  cause: Cause,
  amount: number,
  moved: boolean,
  f: number,
  t: number,
  dim: Dim,
  a: number,
  b: number,
): void {
  if (!moved && a === b) return;
  add(ledger, f, ledgerKey(dim, a), cause, -amount);
  add(ledger, t, ledgerKey(dim, b), cause, amount);
}

/** Closes the month: current → last, folded into the trend, then cleared. */
export function closeMonth(ledger: Ledger): void {
  ledger.months++;
  const w = Math.max(1 / ledger.months, 1 / TREND_MONTHS);
  for (const map of ledger.provinces) {
    for (const e of map.values()) {
      for (let c = 0; c < CAUSE_COUNT; c++) {
        const v = e.current[c] ?? 0;
        e.last[c] = v;
        e.trend[c] = (e.trend[c] ?? 0) * (1 - w) + v * w;
        e.current[c] = 0;
      }
    }
  }
}

/** Smoothed yearly change per cause for a key (zeros if nothing recorded). */
export function yearlyTrend(ledger: Ledger, province: number, key: number): number[] {
  const e = ledger.provinces[province]?.get(key);
  const out: number[] = [];
  for (let c = 0; c < CAUSE_COUNT; c++) out.push((e?.trend[c] ?? 0) * 12);
  return out;
}
