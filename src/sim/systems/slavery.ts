/**
 * Slavery and the slave trade (DESIGN §5, D35), monthly. Conquest (war) and raids (yearly, war.ts)
 * also enslave; the economy decides what slaves work at.
 * - Manumission: `manumissionMonthly` of slaves are freed into the province's best producer job.
 * - Debt slavery: in owned provinces, producers short of food sell themselves at
 *   debtMonthly × (1 − food eaten).
 * - Trade: `tradeMonthly` × min(1, gain) of a pop's slaves move to the owned land or sea neighbour
 *   where one more slave is worth most (the economy's income signal), if the gain is at least
 *   `tradeMinGain` (sea routes × `tradeSeaFactor`). Each slave bought costs its buyer `price`, paid
 *   to the seller's owner (nothing when the seller is unowned land; between one polity's own
 *   provinces it nets out); buyers never spend more than their treasury.
 * Children of slaves are slaves (growth keeps a pop's job).
 */
import { Cause } from '../ledger';
import { Job, NO_OWNER, type SimState } from '../state';
import type { MapData } from '../map';
import type { System } from '../tick';
import { applyMoves, JOB_COUNT, planMove, wholePeople, type PopContext } from './context';

/** Producers: food jobs and artisans (D29). */
function isProducer(ctx: PopContext, job: number): boolean {
  return job === Job.Artisan || ctx.content.pops.foodJobs[job] !== undefined;
}

/**
 * The producer job where one more worker is worth most in province `p`, among those practised
 * there (farming if none is); freed slaves take it up.
 */
export function bestProducer(ctx: PopContext, p: number): number {
  const base = p * JOB_COUNT;
  let best: number = Job.Farmer;
  let bestIncome = -1;
  for (let j = 0; j < JOB_COUNT; j++) {
    if (!isProducer(ctx, j) || (ctx.workers[base + j] ?? 0) < 1) continue;
    const y = ctx.income[base + j] ?? 0;
    if (y > bestIncome) {
      best = j;
      bestIncome = y;
    }
  }
  return best;
}

export function createSlaverySystem(ctx: PopContext): System {
  let budget = new Float64Array(0);
  let flow = new Float64Array(0);
  return {
    name: 'slavery',
    cadence: 'monthly',
    run: (state, map) => {
      planManumission(ctx, state);
      applyMoves(ctx, state.pops, Cause.Freed);
      planDebtSlavery(ctx, state);
      applyMoves(ctx, state.pops, Cause.Enslaved);
      const polities = state.polities.name.length;
      if (budget.length < polities) budget = new Float64Array(polities * 2);
      if (flow.length !== ctx.provinceCount) flow = new Float64Array(ctx.provinceCount);
      for (let i = 0; i < polities; i++) budget[i] = state.polities.treasury[i] ?? 0;
      flow.fill(0);
      planTrade(ctx, state, map, budget);
      // `flow` gets slaves sold out of each province (negative = bought in).
      applyMoves(ctx, state.pops, Cause.SlaveTrade, flow);
      settle(ctx, state, flow);
    },
  };
}

function planManumission(ctx: PopContext, state: SimState): void {
  const rate = ctx.content.pops.slavery.manumissionMonthly;
  const pops = state.pops;
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1 || pops.job[id] !== Job.Slave) continue;
    const p = pops.province[id] ?? 0;
    const amount = wholePeople(state.rng, (pops.size[id] ?? 0) * rate);
    const c = pops.culture[id] ?? 0;
    planMove(ctx, id, amount, p, c, pops.religion[id] ?? 0, bestProducer(ctx, p));
  }
}

function planDebtSlavery(ctx: PopContext, state: SimState): void {
  const rate = ctx.content.pops.slavery.debtMonthly;
  const pops = state.pops;
  const owners = state.provinces.ownerId;
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
    const job = pops.job[id] ?? 0;
    const p = pops.province[id] ?? 0;
    if (!isProducer(ctx, job) || (owners[p] ?? NO_OWNER) === NO_OWNER) continue;
    const short = 1 - (ctx.jobFed[p * JOB_COUNT + job] ?? 1);
    if (short <= 0) continue;
    const amount = wholePeople(state.rng, (pops.size[id] ?? 0) * rate * short);
    planMove(ctx, id, amount, p, pops.culture[id] ?? 0, pops.religion[id] ?? 0, Job.Slave);
  }
}

function planTrade(ctx: PopContext, state: SimState, map: MapData, budget: Float64Array): void {
  const S = ctx.content.pops.slavery;
  const pops = state.pops;
  const owners = state.provinces.ownerId;
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1 || pops.job[id] !== Job.Slave) continue;
    const from = pops.province[id] ?? 0;
    const province = map.provinces[from];
    if (!province) continue;
    const here = Math.max(ctx.income[from * JOB_COUNT + Job.Slave] ?? 0, 1e-9);
    let best = -1;
    let bestRate = 0;
    for (let s = 0; s < 2; s++) {
      const sea = s === 1;
      for (const to of sea ? province.seaNeighbours : province.neighbours) {
        if ((owners[to] ?? NO_OWNER) === NO_OWNER) continue;
        const gain = ((ctx.income[to * JOB_COUNT + Job.Slave] ?? 0) - here) / here;
        if (gain < S.tradeMinGain) continue;
        const rate = S.tradeMonthly * Math.min(1, gain) * (sea ? S.tradeSeaFactor : 1);
        if (rate > bestRate) {
          best = to;
          bestRate = rate;
        }
      }
    }
    if (best < 0) continue;
    const size = pops.size[id] ?? 0;
    let amount = wholePeople(state.rng, size * bestRate);
    const buyer = owners[best] ?? NO_OWNER;
    // Buying within one's own polity is free; otherwise only what the treasury can pay for.
    if (amount > 0 && buyer !== (owners[from] ?? NO_OWNER)) {
      const money = budget[buyer] ?? 0;
      amount = Math.min(amount, Math.floor(money / S.price));
      // The whole pop moves when under one person would stay, so that is what gets paid for.
      const cost = (size - amount < 1 ? size : amount) * S.price;
      if (cost > money) amount = 0;
      else budget[buyer] = money - cost;
    }
    planMove(ctx, id, amount, best, pops.culture[id] ?? 0, pops.religion[id] ?? 0, Job.Slave);
  }
}

/** Pays for the slaves that actually moved and counts them for the chronicle. */
function settle(ctx: PopContext, state: SimState, flow: Float64Array): void {
  const price = ctx.content.pops.slavery.price;
  const owners = state.provinces.ownerId;
  const treasury = state.polities.treasury;
  const imports = state.provinces.slaveImports;
  for (let p = 0; p < flow.length; p++) {
    const sold = flow[p] ?? 0;
    if (sold === 0) continue;
    imports[p] = (imports[p] ?? 0) - sold;
    const owner = owners[p] ?? NO_OWNER;
    if (owner !== NO_OWNER) treasury[owner] = (treasury[owner] ?? 0) + sold * price;
  }
}
