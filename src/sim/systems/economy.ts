/**
 * Economy (DESIGN §6, D29; replaces the D22 food model): each province makes food and goods and
 * shares them out by job.
 * - Food: farmers, herders and hunter-gatherers work land with diminishing returns (D22): land
 *   capacity C depends on terrain; with w workers (x = w / C) one more worker yields
 *   feeds × (1 − (1 − o)·min(x, 1)), falling to `overflowYield` (o) of it once the land is full.
 *   All food output is scaled by this year's harvest, less so where farmland is river-fed.
 *   Irrigation works (D30) add farmer capacity and shield more farmland, per level.
 * - Goods: each artisan makes `goodsPerArtisan`; a person needs one.
 * - Slaves (D35) work at `slavery.output` of a free worker where most needed: if the province's
 *   food without them is short of need, they join the farmers on the land (sharing its diminishing
 *   returns); otherwise they make goods.
 * - Sharing: food and goods are pooled per province and split by job weight (`shares`), so
 *   chiefs eat first and slaves last. needsMet = foodNeedWeight × food + (1 − it) × goods, each
 *   capped at 1. Only food shortage kills (growth reads `jobFed`).
 * - Tax (D31): an owned province gives `taxRate` of its food and goods to its owner's treasury
 *   before sharing, but only from surplus beyond everyone's full share; unowned land pays none.
 * - Income (the job-change signal): what one more worker adds, valued by local scarcity: full
 *   value below need, `surplusValue` of it once supply passes ~1.1× need.
 * - Techs (D34): the owner's food, goods and tax bonuses add to output and the tax rate.
 * Runs first each month; the systems after it read the context.
 */
import { TechBonus } from '../content';
import type { MapData } from '../map';
import { Job, NO_OWNER, type SimState } from '../state';
import type { System } from '../tick';
import { godHarvestFactor } from './harvest';
import { fitContext, JOB_COUNT, type PopContext } from './context';
import { polityBonus } from './tech';

export function createEconomySystem(ctx: PopContext): System {
  return {
    name: 'economy',
    cadence: 'monthly',
    run: (state, map) => {
      computeEconomy(ctx, state, map);
    },
  };
}

/** Value of one more unit at a supply/need ratio: 1 when short, `surplus` when in plenty. */
export function scarcityValue(ratio: number, surplus: number): number {
  if (ratio <= 0.9) return 1;
  if (ratio >= 1.1) return surplus;
  return 1 + ((ratio - 0.9) / 0.2) * (surplus - 1);
}

/** Food from `w` workers on land of capacity `cap` (each yields `feeds`, down to `o` of it once full). */
function landFood(feeds: number, cap: number, w: number, o: number): number {
  if (cap <= 0) return feeds * o * w;
  const x = Math.min(w / cap, 1);
  // Integral of the marginal yield from 0 to w.
  return feeds * (cap * (x - ((1 - o) * x * x) / 2) + o * Math.max(0, w - cap));
}

/** Food from one more worker on that land. */
function landMarginal(feeds: number, cap: number, w: number, o: number): number {
  if (cap <= 0) return feeds * o;
  return feeds * (1 - (1 - o) * Math.min(w / cap, 1));
}

export function computeEconomy(ctx: PopContext, state: SimState, map: MapData): void {
  fitContext(ctx, map);
  const { people, needsMet, workers, capacity, marginal, income, jobNeeds, jobFed } = ctx;
  const params = ctx.content.pops;
  const pops = state.pops;
  people.fill(0);
  workers.fill(0);
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
    const p = pops.province[id] ?? 0;
    const size = pops.size[id] ?? 0;
    people[p] = (people[p] ?? 0) + size;
    const k = p * JOB_COUNT + (pops.job[id] ?? 0);
    workers[k] = (workers[k] ?? 0) + size;
  }
  const o = params.overflowYield;
  const wFood = params.foodNeedWeight;
  for (let p = 0; p < ctx.provinceCount; p++) {
    const province = map.provinces[p];
    if (!province) continue;
    // River-fed farmland (irrigation, floods) feels the year's harvest swing less.
    const farmer = params.foodJobs[Job.Farmer];
    const riverCap = farmer ? province.riverKm * farmer.perRiverKm : 0;
    const landCap = farmer ? province.areaKm2 * farmer.perKm2 : 0;
    const irrigation = state.provinces.irrigation[p] ?? 0;
    const B = params.building;
    const riverShare = Math.min(
      1,
      (riverCap + landCap > 0 ? riverCap / (riverCap + landCap) : 0) +
        irrigation * B.irrigationShield,
    );
    const farmBoost = 1 + irrigation * B.irrigationCapacity;
    const owner = state.provinces.ownerId[p] ?? NO_OWNER;
    const content = ctx.content;
    // A god famine or bumper year hits after river shielding, so rivers don't soften it.
    const harvest =
      (1 +
        ((state.provinces.harvest[p] ?? 1) - 1) * (1 - params.harvestRiverDamping * riverShare)) *
      godHarvestFactor(state, p) *
      (1 + polityBonus(content, state, owner, TechBonus.Food));
    const goodsPerArtisan =
      params.goodsPerArtisan * (1 + polityBonus(content, state, owner, TechBonus.Goods));
    const base = p * JOB_COUNT;
    let food = 0;
    let weight = 0;
    for (let j = 0; j < JOB_COUNT; j++) {
      const k = base + j;
      const w = workers[k] ?? 0;
      weight += w * (params.shares[j] ?? 1);
      const f = params.foodJobs[j];
      if (!f) {
        capacity[k] = 0;
        marginal[k] = j === Job.Artisan ? goodsPerArtisan : 0;
        continue;
      }
      const open = Math.max(
        0,
        1 -
          province.desert * (1 - f.desert) -
          province.mountain * (1 - f.mountain) -
          province.steppe * (1 - f.steppe),
      );
      const cap =
        (province.areaKm2 * f.perKm2 * open + province.riverKm * f.perRiverKm) *
        (j === Job.Farmer ? farmBoost : 1);
      capacity[k] = cap;
      marginal[k] = landMarginal(harvest * f.feeds, cap, w, o);
      food += landFood(harvest * f.feeds, cap, w, o);
    }
    let goods = (workers[base + Job.Artisan] ?? 0) * goodsPerArtisan;
    // Slaves work where most needed (D35): on the land if food is short without them, else crafts.
    const slaves = workers[base + Job.Slave] ?? 0;
    const slaveOutput = params.slavery.output;
    const farmFeeds = farmer ? harvest * farmer.feeds : 0;
    const slavesFarm = farmer !== undefined && food < (people[p] ?? 0);
    ctx.slavesFarm[p] = slavesFarm ? 1 : 0;
    if (slavesFarm) {
      const k = base + Job.Farmer;
      const cap = capacity[k] ?? 0;
      const free = workers[k] ?? 0;
      const labour = free + slaveOutput * slaves;
      food += landFood(farmFeeds, cap, labour, o) - landFood(farmFeeds, cap, free, o);
      marginal[k] = landMarginal(farmFeeds, cap, labour, o);
      marginal[base + Job.Slave] = slaveOutput * (marginal[k] ?? 0);
    } else {
      goods += slaveOutput * slaves * goodsPerArtisan;
      marginal[base + Job.Slave] = slaveOutput * goodsPerArtisan;
    }
    // Tax takes taxRate of output, but only from what's left once everyone has their full share.
    const taxRate =
      owner === NO_OWNER
        ? 0
        : params.taxRate * (1 + polityBonus(content, state, owner, TechBonus.Tax));
    const foodTax = Math.min(taxRate * food, Math.max(0, food - weight));
    const goodsTax = Math.min(taxRate * goods, Math.max(0, goods - weight));
    ctx.tax[p] = foodTax + goodsTax;
    if (owner !== NO_OWNER) {
      state.polities.treasury[owner] = (state.polities.treasury[owner] ?? 0) + foodTax + goodsTax;
    }
    food -= foodTax;
    goods -= goodsTax;
    const n = people[p] ?? 0;
    const foodRatio = n > 0 ? food / n : 0;
    const goodsRatio = n > 0 ? goods / n : 0;
    ctx.foodRatio[p] = foodRatio;
    ctx.goodsRatio[p] = goodsRatio;
    const foodValue = wFood * scarcityValue(foodRatio, params.foodSurplusValue);
    const goodsValue = (1 - wFood) * scarcityValue(goodsRatio, params.goodsSurplusValue);
    // Food and goods per unit of consumption weight.
    const foodPerWeight = weight > 0 ? food / weight : 0;
    const goodsPerWeight = weight > 0 ? goods / weight : 0;
    let met = 0;
    let fedSum = 0;
    for (let j = 0; j < JOB_COUNT; j++) {
      const k = base + j;
      const share = params.shares[j] ?? 1;
      const fed = n > 0 ? Math.min(1, foodPerWeight * share) : 1;
      const supplied = n > 0 ? Math.min(1, goodsPerWeight * share) : 1;
      jobFed[k] = fed;
      jobNeeds[k] = wFood * fed + (1 - wFood) * supplied;
      met += (workers[k] ?? 0) * (jobNeeds[k] ?? 0);
      fedSum += (workers[k] ?? 0) * fed;
      income[k] =
        params.foodJobs[j] || (j === Job.Slave && slavesFarm)
          ? (marginal[k] ?? 0) * foodValue
          : j === Job.Artisan || j === Job.Slave
            ? (marginal[k] ?? 0) * goodsValue
            : 0;
    }
    needsMet[p] = n > 0 ? met / n : 1;
    ctx.avgFed[p] = n > 0 ? fedSum / n : 1;
  }
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
    pops.needsMet[id] = jobNeeds[(pops.province[id] ?? 0) * JOB_COUNT + (pops.job[id] ?? 0)] ?? 0;
  }
}
