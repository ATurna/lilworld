/**
 * Treasury spending (DESIGN §7, D30). Each month, right after the economy, every polity spends its
 * treasury in a fixed priority, each step across all its provinces (in id order) before the next:
 * 1. Upkeep: warriors are paid `warriorUpkeep` each; then dependants (priests, chiefs, artisans)
 *    are topped up to a full share of food. If the warriors can't all be paid, the unpaid share
 *    drifts back to farming (`unpaidDesertion` a month).
 * 2. Famine relief: provinces whose food falls short of need get everyone topped up.
 * 3. Feasts: provinces whose average unrest is at least `feastAbove` get `feastCalm` taken off
 *    their unrest target this month, for `feastCost` per person.
 * 4. Offerings: `offeringCost` per person; the share paid pulls pops toward the owner's religion
 *    (conversion system).
 * The treasury is one food-equivalent number (tax on food and goods); one unit feeds one person
 * for a month. Top-ups raise the fed share of the jobs they reach, so needsMet rises with them.
 */
import { Cause } from '../ledger';
import { Job, NO_OWNER, type SimState } from '../state';
import type { System } from '../tick';
import { applyMoves, JOB_COUNT, planMove, wholePeople, type PopContext } from './context';

/** Job bit masks for top-ups. */
const DEPENDANTS = (1 << Job.Priest) | (1 << Job.Chief) | (1 << Job.Artisan);
const EVERYONE = (1 << JOB_COUNT) - 1;

export function createTreasurySystem(ctx: PopContext): System {
  /** Per polity: warriors and the share of their upkeep paid this month. */
  let warriors = new Float64Array(0);
  let paid = new Float64Array(0);
  return {
    name: 'treasury',
    cadence: 'monthly',
    run: (state) => {
      const count = state.polities.name.length;
      if (warriors.length < count) {
        warriors = new Float64Array(count * 2);
        paid = new Float64Array(count * 2);
      }
      spendTreasury(ctx, state, warriors, paid);
    },
  };
}

function spendTreasury(
  ctx: PopContext,
  state: SimState,
  warriors: Float64Array,
  paid: Float64Array,
): void {
  const P = ctx.content.pops;
  const owners = state.provinces.ownerId;
  const treasury = state.polities.treasury;
  const count = state.polities.name.length;
  const n = ctx.provinceCount;
  ctx.relief.fill(0);
  ctx.feast.fill(0);
  ctx.offering.fill(0);
  warriors.fill(0);
  for (let p = 0; p < n; p++) {
    const owner = owners[p] ?? NO_OWNER;
    if (owner === NO_OWNER) continue;
    warriors[owner] = (warriors[owner] ?? 0) + (ctx.workers[p * JOB_COUNT + Job.Warrior] ?? 0);
  }
  // 1. Upkeep: warriors first, then dependants.
  for (let pol = 0; pol < count; pol++) {
    const cost = (warriors[pol] ?? 0) * P.warriorUpkeep;
    const pay = Math.min(treasury[pol] ?? 0, cost);
    treasury[pol] = (treasury[pol] ?? 0) - pay;
    paid[pol] = cost > 0 ? pay / cost : 1;
  }
  for (let p = 0; p < n; p++) {
    const owner = owners[p] ?? NO_OWNER;
    if (owner !== NO_OWNER)
      spend(state, owner, topUp(ctx, state, p, DEPENDANTS, treasury[owner] ?? 0));
  }
  // 2. Famine relief where the province can't feed itself.
  for (let p = 0; p < n; p++) {
    const owner = owners[p] ?? NO_OWNER;
    if (owner === NO_OWNER || (ctx.foodRatio[p] ?? 1) >= 1) continue;
    spend(state, owner, topUp(ctx, state, p, EVERYONE, treasury[owner] ?? 0));
  }
  // 3. Feasts in restless provinces (part-paid feasts calm less).
  for (let p = 0; p < n; p++) {
    const owner = owners[p] ?? NO_OWNER;
    if (owner === NO_OWNER || averageUnrest(state, p) < P.feastAbove) continue;
    const cost = (ctx.people[p] ?? 0) * P.feastCost;
    if (cost <= 0) continue;
    const pay = Math.min(treasury[owner] ?? 0, cost);
    spend(state, owner, pay);
    ctx.feast[p] = (P.feastCalm * pay) / cost;
  }
  // 4. Offerings.
  for (let p = 0; p < n; p++) {
    const owner = owners[p] ?? NO_OWNER;
    if (owner === NO_OWNER) continue;
    const cost = (ctx.people[p] ?? 0) * P.offeringCost;
    if (cost <= 0) continue;
    const pay = Math.min(treasury[owner] ?? 0, cost);
    spend(state, owner, pay);
    ctx.offering[p] = pay / cost;
  }
  // Unpaid warriors go back to farming.
  const pops = state.pops;
  for (let p = 0; p < n; p++) {
    const owner = owners[p] ?? NO_OWNER;
    if (owner === NO_OWNER) continue;
    const unpaid = 1 - (paid[owner] ?? 1);
    if (unpaid <= 0) continue;
    const list = pops.byProvince[p];
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const id = list[i] ?? 0;
      if (pops.job[id] !== Job.Warrior) continue;
      const amount = wholePeople(state.rng, (pops.size[id] ?? 0) * unpaid * P.unpaidDesertion);
      planMove(ctx, id, amount, p, pops.culture[id] ?? 0, pops.religion[id] ?? 0, Job.Farmer);
    }
  }
  applyMoves(ctx, pops, Cause.Unpaid);
}

function spend(state: SimState, polity: number, amount: number): void {
  const t = state.polities.treasury;
  // Never below zero, even with rounding.
  t[polity] = Math.max(0, (t[polity] ?? 0) - amount);
}

function averageUnrest(state: SimState, p: number): number {
  const pops = state.pops;
  const list = pops.byProvince[p];
  if (!list) return 0;
  let total = 0;
  let weighted = 0;
  for (let i = 0; i < list.length; i++) {
    const id = list[i] ?? 0;
    const size = pops.size[id] ?? 0;
    total += size;
    weighted += size * (pops.unrest[id] ?? 0);
  }
  return total > 0 ? weighted / total : 0;
}

/**
 * Gives food to the jobs in `mask` in province `p`, up to `budget`, raising each job's fed share
 * toward 1 by the same fraction of its gap. Updates needs met for the jobs, province and pops.
 * Returns what was spent.
 */
export function topUp(
  ctx: PopContext,
  state: SimState,
  p: number,
  mask: number,
  budget: number,
): number {
  const base = p * JOB_COUNT;
  let cost = 0;
  for (let j = 0; j < JOB_COUNT; j++) {
    if ((mask & (1 << j)) === 0) continue;
    cost += (ctx.workers[base + j] ?? 0) * (1 - (ctx.jobFed[base + j] ?? 1));
  }
  const people = ctx.people[p] ?? 0;
  if (cost <= 0 || budget <= 0 || people <= 0) return 0;
  const pay = Math.min(budget, cost);
  const frac = pay / cost;
  const wFood = ctx.content.pops.foodNeedWeight;
  let fedGain = 0;
  for (let j = 0; j < JOB_COUNT; j++) {
    if ((mask & (1 << j)) === 0) continue;
    const k = base + j;
    const gain = (1 - (ctx.jobFed[k] ?? 1)) * frac;
    ctx.jobFed[k] = Math.min(1, (ctx.jobFed[k] ?? 0) + gain);
    ctx.jobNeeds[k] = Math.min(1, (ctx.jobNeeds[k] ?? 0) + wFood * gain);
    fedGain += (ctx.workers[k] ?? 0) * gain;
  }
  ctx.avgFed[p] = (ctx.avgFed[p] ?? 0) + fedGain / people;
  ctx.needsMet[p] = (ctx.needsMet[p] ?? 0) + (wFood * fedGain) / people;
  ctx.relief[p] = (ctx.relief[p] ?? 0) + pay;
  const pops = state.pops;
  const list = pops.byProvince[p];
  if (list) {
    for (let i = 0; i < list.length; i++) {
      const id = list[i] ?? 0;
      pops.needsMet[id] = ctx.jobNeeds[base + (pops.job[id] ?? 0)] ?? 0;
    }
  }
  return pay;
}
