/**
 * Revolts (DESIGN §7, D31): an owned province whose average unrest is at least `revoltThreshold`
 * rises with a monthly chance. Rebel strength is Σ size × unrest over its non-warrior pops; the
 * owner's is its warriors there × `warriorStrength`; rebels win with probability
 * rebels / (rebels + warriors). Winners found a new polity of their (unrest-weighted) largest
 * culture and religion, and the province's unrest resets. Crushed rebels lose people and some
 * unrest. Every revolt is logged in `state.events` for the chronicle.
 */
import type { Content } from '../content';
import { Cause, recordPop } from '../ledger';
import { kindForCulture, uniqueName } from '../polities';
import { next } from '../rng';
import { addPolity, Job, NO_OWNER, PolityKind, removePop, type SimState } from '../state';
import type { System } from '../tick';
import type { PopContext } from './context';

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
        const defence = warriors * P.warriorStrength;
        const won = next(state.rng) * (rebels + defence) < rebels;
        let newPolity = NO_OWNER;
        if (won) {
          newPolity = foundRebels(state, content, p, cultureWeight, religionWeight);
          owners[p] = newPolity;
          moveCapital(state, owner);
          for (let i = 0; i < list.length; i++) pops.unrest[list[i] ?? 0] = 0;
        } else {
          crush(ctx, state, p);
        }
        state.events.push({
          day: state.day,
          type: 'revolt',
          province: p,
          polity: owner,
          rebels: newPolity,
        });
      }
    },
  };
}

/** A new polity for the rebels of province `p`; returns its id. */
function foundRebels(
  state: SimState,
  content: Content,
  p: number,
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

/** If `polity` lost its capital, its lowest-id remaining province becomes the capital. */
function moveCapital(state: SimState, polity: number): void {
  const owners = state.provinces.ownerId;
  if (owners[state.polities.capital[polity] ?? 0] === polity) return;
  const next = owners.indexOf(polity);
  if (next >= 0) state.polities.capital[polity] = next;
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
