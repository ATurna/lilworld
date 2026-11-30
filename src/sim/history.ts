/**
 * Population history (DESIGN §3, D14, D25): sampled once a sim year for charts. UI data like the
 * ledger: sim logic never reads it, and it is not saved or hashed. Memory stays bounded on long
 * runs: past MAX_SAMPLES, every other sample is dropped and the interval doubles.
 */
import type { SimState } from './state';

export const MAX_SAMPLES = 1000;

export interface History {
  /** Sim day of each sample. */
  days: number[];
  /** Years between samples (1, 2, 4, …). */
  interval: number;
  /** Years seen since the last kept sample (sampling happens when this reaches `interval`). */
  pending: number;
  /** People per province, per sample. */
  province: number[][];
  /** People per (province, culture): key province * CULTURE_STRIDE + culture. Zero-padded. */
  provinceCulture: Map<number, number[]>;
  /** People per culture across the map, per sample. */
  culture: number[][];
}

const CULTURE_STRIDE = 0x10000;

export function createHistory(): History {
  return {
    days: [],
    interval: 1,
    pending: 0,
    province: [],
    provinceCulture: new Map(),
    culture: [],
  };
}

export function resetHistory(h: History): void {
  Object.assign(h, createHistory());
}

/** Called once a sim year; keeps every `interval`-th year. */
export function recordYear(
  h: History,
  state: SimState,
  provinceCount: number,
  cultureCount: number,
): void {
  if (++h.pending < h.interval) return;
  h.pending = 0;
  const n = h.days.length;
  h.days.push(state.day);
  const byProvince = new Float64Array(provinceCount);
  const byCulture = new Float64Array(cultureCount);
  const pairs = new Map<number, number>();
  const pops = state.pops;
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
    const p = pops.province[id] ?? 0;
    const c = pops.culture[id] ?? 0;
    const size = pops.size[id] ?? 0;
    byProvince[p] = (byProvince[p] ?? 0) + size;
    byCulture[c] = (byCulture[c] ?? 0) + size;
    const key = p * CULTURE_STRIDE + c;
    pairs.set(key, (pairs.get(key) ?? 0) + size);
  }
  push(h.province, byProvince, n);
  push(h.culture, byCulture, n);
  for (const [key, size] of pairs) {
    let series = h.provinceCulture.get(key);
    if (!series) {
      series = new Array<number>(n).fill(0);
      h.provinceCulture.set(key, series);
    }
    series.push(size);
  }
  // Series that had people before but none now get a zero, so every series has n + 1 samples.
  for (const series of h.provinceCulture.values()) if (series.length === n) series.push(0);
  if (h.days.length > MAX_SAMPLES) halve(h);
}

function push(series: number[][], values: Float64Array, n: number): void {
  for (let i = 0; i < values.length; i++) {
    let s = series[i];
    if (!s) {
      s = new Array<number>(n).fill(0);
      series[i] = s;
    }
    s.push(values[i] ?? 0);
  }
}

/** Keeps every other sample (always the latest), doubling the interval. */
function halve(h: History): void {
  const keep = <T>(a: T[]): T[] => a.filter((_, i) => (a.length - 1 - i) % 2 === 0);
  h.days = keep(h.days);
  h.province = h.province.map(keep);
  h.culture = h.culture.map(keep);
  for (const [k, s] of h.provinceCulture) h.provinceCulture.set(k, keep(s));
  h.interval *= 2;
}

export function provinceSeries(h: History, province: number): number[] {
  return h.province[province] ?? [];
}

export function provinceCultureSeries(h: History, province: number, culture: number): number[] {
  return h.provinceCulture.get(province * CULTURE_STRIDE + culture) ?? [];
}

export function cultureSeries(h: History, culture: number): number[] {
  return h.culture[culture] ?? [];
}
