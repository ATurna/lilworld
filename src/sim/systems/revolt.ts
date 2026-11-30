/**
 * Revolts (DESIGN §7, D31): an owned province whose average unrest is at least `revoltThreshold`
 * rises with a monthly chance. Rebel strength is Σ size × unrest over its non-warrior pops; the
 * owner's is its warriors there × `warriorStrength` × its tech warrior bonus (D34); rebels win with probability
 * rebels / (rebels + warriors). Winners found a new polity of their (unrest-weighted) largest
 * culture and religion, the province's unrest resets and its slaves go free into its best producer
 * job (D35). Crushed rebels lose people and some
 * unrest. Every revolt is logged in `state.events` for the chronicle.
 */
import { TechBonus, type Content } from '../content';
import { Cause, recordPop } from '../ledger';
import { kindForCulture, moveCapital, uniqueName } from '../polities';
import { next } from '../rng';
import { addPolity, Job, NO_OWNER, PolityKind, removePop, type SimState } from '../state';
import type { System } from '../tick';
import { applyMoves, planMove, type PopContext } from './context';
import { bestProducer } from './slavery';
import { polityBonus } from './tech';

export function createRevoltSystem(ctx: PopContext): System {
  const content = ctx.content;
  const cultureWeight = new Float64Array(content.cultures.length);
  const religionWeight = new Float64Array(content.religions.length);
  return {
    name: 'revolt',
    cadence: 'monthly',
    run: (state) => {
      const P = content.pops;
      const pops = state.pops;
      const owners = state.provinces.ownerId;
      for (let p = 0; p < owners.length; p++) {
        const owner = owners[p] ?? NO_OWNER;
        const list = pops.byProvince[p];
        if (owner === NO_OWNER || !list) continue;
        let people = 0;
        let unrest = 0;
        let rebels = 0;
        let warriors = 0;
        for (let i = 0; i < list.length; i++) {
          const id = list[i] ?? 0;
          const size = pops.size[id] ?? 0;
          const u = size * (pops.unrest[id] ?? 0);
          people += size;
          unrest += u;
          if (pops.job[id] === Job.Warrior) warriors += size;
          else rebels += u;
        }
        if (people < 1 || unrest / people < P.revoltThreshold) continue;
        if (next(state.rng) >= P.revoltMonthly) continue;
        fight(ctx, state, p, owner, rebels, warriors, cultureWeight, religionWeight);
      }
    },
  };
}

/**
 * God tool (M5): province `p`'s people rise at once at full unrest and fight its warriors as in
 * a normal revolt. Unowned or empty land has no one to rise against, so nothing happens.
 */
export function inciteRevolt(ctx: PopContext, state: SimState, p: number): void {
  const owner = state.provinces.ownerId[p] ?? NO_OWNER;
  const list = state.pops.byProvince[p];
  if (owner === NO_OWNER || !list || list.length === 0) return;
  const pops = state.pops;
  let rebels = 0;
  let warriors = 0;
  for (let i = 0; i < list.length; i++) {
    const id = list[i] ?? 0;
    pops.unrest[id] = 1;
    if (pops.job[id] === Job.Warrior) warriors += pops.size[id] ?? 0;
    else rebels += pops.size[id] ?? 0;
  }
  const content = ctx.content;
  fight(
    ctx,
    state,
    p,
    owner,
    rebels,
    warriors,
    new Float64Array(content.cultures.length),
    new Float64Array(content.religions.length),
  );
}

/** Rebels of province `p` (strength `rebels`) fight its `warriors`; logs the revolt. */
function fight(
  ctx: PopContext,
  state: SimState,
  p: number,
  owner: number,
  rebels: number,
  warriors: number,
  cultureWeight: Float64Array,
  religionWeight: Float64Array,
): void {
  const content = ctx.content;
  const pops = state.pops;
  const list = pops.byProvince[p] ?? [];
  const defence =
    warriors *
    content.pops.warriorStrength *
    (1 + polityBonus(content, state, owner, TechBonus.Warriors));
  const won = next(state.rng) * (rebels + defence) < rebels;
  let newPolity = NO_OWNER;
  if (won) {
    newPolity = foundRebels(state, content, p, owner, cultureWeight, religionWeight);
    state.provinces.ownerId[p] = newPolity;
    moveCapital(state, owner);
    for (let i = 0; i < list.length; i++) pops.unrest[list[i] ?? 0] = 0;
    freeSlaves(ctx, state, p);
  } else {
    crush(ctx, state, p);
  }
  state.events.push({
    day: state.day,
    type: 'revolt',
    province: p,
    polity: owner,
    other: newPolity,
  });
}

/** A successful revolt frees the province's slaves into its best producer job (D35). */
function freeSlaves(ctx: PopContext, state: SimState, p: number): void {
  const pops = state.pops;
  const job = bestProducer(ctx, p);
  for (const id of pops.byProvince[p] ?? []) {
    if (pops.job[id] !== Job.Slave) continue;
    planMove(ctx, id, pops.size[id] ?? 0, p, pops.culture[id] ?? 0, pops.religion[id] ?? 0, job);
  }
  applyMoves(ctx, pops, Cause.Freed);
}

/** A new polity for the rebels of province `p`; it keeps the techs of `owner` (D34). Returns its id. */
function foundRebels(
  state: SimState,
  content: Content,
  p: number,
  owner: number,
  cultureWeight: Float64Array,
  religionWeight: Float64Array,
): number {
  const pops = state.pops;
  const list = pops.byProvince[p] ?? [];
  const culture = largestBy(list, pops.culture, state, cultureWeight);
  const religion = largestBy(list, pops.religion, state, religionWeight);
  const taken = new Set(state.polities.name);
  const name = uniqueName(state.rng, content, culture, taken, state.polities.name.length);
  return addPolity(state.polities, {
    name,
    kind: kindForCulture(content, culture) ?? PolityKind.Tribe,
    culture,
    religion,
    capital: p,
    techs: state.polities.techs[owner] ?? 0,
  });
}

/** Value (culture or religion) with the most rebels (size × unrest, non-warriors); ties: lower. */
function largestBy(
  list: readonly number[],
  values: Uint16Array,
  state: SimState,
  weight: Float64Array,
): number {
  const pops = state.pops;
  for (let i = 0; i < list.length; i++) {
    const id = list[i] ?? 0;
    if (pops.job[id] === Job.Warrior) continue;
    const v = values[id] ?? 0;
    weight[v] = (weight[v] ?? 0) + (pops.size[id] ?? 0) * (pops.unrest[id] ?? 0);
  }
  let best = -1;
  for (let i = 0; i < list.length; i++) {
    const v = values[list[i] ?? 0] ?? 0;
    const w = weight[v] ?? 0;
    if (best < 0 || w > (weight[best] ?? 0) || (w === (weight[best] ?? 0) && v < best)) best = v;
  }
  for (let i = 0; i < list.length; i++) weight[values[list[i] ?? 0] ?? 0] = 0;
  return Math.max(best, 0);
}

/** Crushed revolt: rebels (non-warriors) die in proportion to their unrest; unrest falls. */
function crush(ctx: PopContext, state: SimState, p: number): void {
  const P = ctx.content.pops;
  const pops = state.pops;
  // Copy: removing a pop edits the province's list.
  const ids = (pops.byProvince[p] ?? []).slice();
  for (const id of ids) {
    const u = pops.unrest[id] ?? 0;
    pops.unrest[id] = u * P.revoltCrushedUnrest;
    if (pops.job[id] === Job.Warrior) continue;
    const before = pops.size[id] ?? 0;
    const size = before * (1 - P.revoltCrushedDeaths * u);
    const after = size < 1 ? 0 : size;
    const c = pops.culture[id] ?? 0;
    const r = pops.religion[id] ?? 0;
    const j = pops.job[id] ?? 0;
    recordPop(ctx.ledger, p, c, r, j, Cause.Revolt, after - before);
    if (size < 1) removePop(pops, id);
    else pops.size[id] = size;
  }
}
