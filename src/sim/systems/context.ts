/**
 * Shared scratch for the monthly pop systems (D22): per-province figures computed by the food
 * system at the start of each month and read by the systems after it, plus a buffer of planned
 * moves. Nothing here is saved; it is recomputed from SimState every month.
 */
import type { Content } from '../content';
import { createLedger, recordMove, type Cause, type Ledger } from '../ledger';
import type { MapData } from '../map';
import { next, type Rng } from '../rng';
import { movePeople, type Job, type PopStore } from '../state';

/** Parts of a province's unrest target (D31). */
export const UnrestPart = {
  Hunger: 0,
  Culture: 1,
  Religion: 2,
  Tax: 3,
  Warriors: 4,
  Feasts: 5,
  Tech: 6,
  Monuments: 7,
  Bondage: 8,
} as const;
export const UNREST_PARTS = 9;

/** Job codes 0..JOB_COUNT-1 (D9). */
export const JOB_COUNT = 8;

export interface PopContext {
  readonly content: Content;
  provinceCount: number;
  /** People per province. */
  people: Float64Array;
  /** Share of needs met per province (people-weighted average over jobs), 0–1. */
  needsMet: Float64Array;
  /** People-weighted average food eaten (share of need, max 1) per province. */
  avgFed: Float64Array;
  /** Food and goods per person, as a share of need (1 = exactly enough). */
  foodRatio: Float64Array;
  goodsRatio: Float64Array;
  /**
   * Indexed [province * JOB_COUNT + job]: workers; land capacity (food jobs); output of one more
   * worker (food for food jobs, goods for artisans); that output's value in needs met (the
   * income signal for job change, D29); needs met and food eaten (share of need, max 1) by a
   * member of the job.
   */
  workers: Float64Array;
  capacity: Float64Array;
  marginal: Float64Array;
  income: Float64Array;
  jobNeeds: Float64Array;
  jobFed: Float64Array;
  /** 1 where slaves work the land this month, 0 where they make goods (D35). */
  slavesFarm: Uint8Array;
  /** Food and goods taken as tax this month per province (D31). */
  tax: Float64Array;
  /**
   * Treasury spending this month per province (D30): food given as upkeep top-ups and famine
   * relief; unrest taken off the target by feasts; share of full offerings paid (0–1).
   */
  relief: Float64Array;
  feast: Float64Array;
  offering: Float64Array;
  /**
   * Unrest per province (D31), people-weighted averages over its pops, indexed
   * [province * UNREST_PARTS + part]: what pushes the target up (hunger, culture, religion, tax,
   * bondage for slaves, D35) and what warriors, feasts, techs (D34) and monuments (D30) take off it. Panel data, written by the unrest system.
   */
  unrestParts: Float64Array;
  /** Planned moves, applied together after planning so the order of pops doesn't matter. */
  moves: Moves;
  /** Why numbers change, for the region panel (UI data; sim logic never reads it). */
  ledger: Ledger;
}

export interface Moves {
  n: number;
  from: Int32Array;
  amount: Float64Array;
  province: Int32Array;
  culture: Int32Array;
  religion: Int32Array;
  job: Uint8Array;
}

export function createPopContext(content: Content): PopContext {
  return {
    content,
    provinceCount: 0,
    people: new Float64Array(0),
    needsMet: new Float64Array(0),
    avgFed: new Float64Array(0),
    foodRatio: new Float64Array(0),
    goodsRatio: new Float64Array(0),
    workers: new Float64Array(0),
    capacity: new Float64Array(0),
    marginal: new Float64Array(0),
    income: new Float64Array(0),
    jobNeeds: new Float64Array(0),
    jobFed: new Float64Array(0),
    slavesFarm: new Uint8Array(0),
    tax: new Float64Array(0),
    relief: new Float64Array(0),
    feast: new Float64Array(0),
    offering: new Float64Array(0),
    unrestParts: new Float64Array(0),
    moves: createMoves(256),
    ledger: createLedger(),
  };
}

/** Sizes the per-province arrays for `map` (reallocates only when the province count changes). */
export function fitContext(ctx: PopContext, map: MapData): void {
  const n = map.provinces.length;
  if (ctx.provinceCount === n) return;
  ctx.provinceCount = n;
  ctx.people = new Float64Array(n);
  ctx.needsMet = new Float64Array(n);
  ctx.avgFed = new Float64Array(n);
  ctx.foodRatio = new Float64Array(n);
  ctx.goodsRatio = new Float64Array(n);
  ctx.workers = new Float64Array(n * JOB_COUNT);
  ctx.capacity = new Float64Array(n * JOB_COUNT);
  ctx.marginal = new Float64Array(n * JOB_COUNT);
  ctx.income = new Float64Array(n * JOB_COUNT);
  ctx.jobNeeds = new Float64Array(n * JOB_COUNT);
  ctx.jobFed = new Float64Array(n * JOB_COUNT);
  ctx.slavesFarm = new Uint8Array(n);
  ctx.tax = new Float64Array(n);
  ctx.relief = new Float64Array(n);
  ctx.feast = new Float64Array(n);
  ctx.offering = new Float64Array(n);
  ctx.unrestParts = new Float64Array(n * UNREST_PARTS);
}

function createMoves(capacity: number): Moves {
  return {
    n: 0,
    from: new Int32Array(capacity),
    amount: new Float64Array(capacity),
    province: new Int32Array(capacity),
    culture: new Int32Array(capacity),
    religion: new Int32Array(capacity),
    job: new Uint8Array(capacity),
  };
}

export function planMove(
  ctx: PopContext,
  from: number,
  amount: number,
  province: number,
  culture: number,
  religion: number,
  job: number,
): void {
  if (!(amount > 0)) return;
  let m = ctx.moves;
  if (m.n === m.from.length) {
    const bigger = createMoves(m.n * 2);
    bigger.from.set(m.from);
    bigger.amount.set(m.amount);
    bigger.province.set(m.province);
    bigger.culture.set(m.culture);
    bigger.religion.set(m.religion);
    bigger.job.set(m.job);
    bigger.n = m.n;
    ctx.moves = m = bigger;
  }
  const i = m.n++;
  m.from[i] = from;
  m.amount[i] = amount;
  m.province[i] = province;
  m.culture[i] = culture;
  m.religion[i] = religion;
  m.job[i] = job;
}

/**
 * Applies and clears the planned moves, in the order they were planned, recording each. With
 * `outflow`, people leaving a province are added to it there and subtracted where they arrive.
 */
export function applyMoves(
  ctx: PopContext,
  pops: PopStore,
  cause: Cause,
  outflow?: Float64Array,
): void {
  const m = ctx.moves;
  for (let i = 0; i < m.n; i++) {
    const from = m.from[i] ?? 0;
    const before = pops.size[from] ?? 0;
    const fp = pops.province[from] ?? 0;
    const fc = pops.culture[from] ?? 0;
    const fr = pops.religion[from] ?? 0;
    const fj = pops.job[from] ?? 0;
    const tp = m.province[i] ?? 0;
    const tc = m.culture[i] ?? 0;
    const tr = m.religion[i] ?? 0;
    const tj = m.job[i] ?? 0;
    movePeople(
      pops,
      from,
      m.amount[i] ?? 0,
      tp,
      tc,
      tr,
      tj as Job,
      ctx.content.pops.maxPopsPerProvince,
    );
    // The whole pop moves when under one person would stay, so measure what actually moved.
    const moved = before - (pops.alive[from] === 1 ? (pops.size[from] ?? 0) : 0);
    if (moved > 0) recordMove(ctx.ledger, cause, moved, fp, fc, fr, fj, tp, tc, tr, tj);
    if (outflow && fp !== tp) {
      outflow[fp] = (outflow[fp] ?? 0) + moved;
      outflow[tp] = (outflow[tp] ?? 0) - moved;
    }
  }
  m.n = 0;
}

/**
 * Whole people from an expected number: the fraction becomes one more person with that
 * probability. Keeps small pops changing (slowly) without creating fractional pops.
 */
export function wholePeople(rng: Rng, expected: number): number {
  const whole = Math.floor(expected);
  return next(rng) < expected - whole ? whole + 1 : whole;
}
