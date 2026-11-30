/**
 * Religion conversion (DESIGN §3–4, D19, D22): pops slowly take on their province's largest
 * religion. With migration carrying religions across borders, this is how religions spread and
 * mix: several coexist in a province while the majority slowly absorbs the rest. Offerings paid by
 * the owner (D30) also pull pops of other religions toward the owner's.
 */
import { Cause } from '../ledger';
import { NO_OWNER, type SimState } from '../state';
import type { System } from '../tick';
import { applyMoves, planMove, wholePeople, type PopContext } from './context';
import { runMajorityDrift, type MajorityDrift } from './majority';

export function createConversionSystem(ctx: PopContext): System {
  const { religions, pops: params } = ctx.content;
  const totals = new Float64Array(religions.length);
  const drift: MajorityDrift = {
    field: (state) => state.pops.religion,
    culture: false,
    yearlyRate: () => params.conversionYearly,
  };
  return {
    name: 'conversion',
    cadence: 'monthly',
    run: (state) => {
      runMajorityDrift(ctx, state, drift, totals);
      offeringConversion(ctx, state);
    },
  };
}

/** Pops of other religions convert to the owner's at offeringConversion × share of offerings paid. */
function offeringConversion(ctx: PopContext, state: SimState): void {
  const pops = state.pops;
  const rate = ctx.content.pops.offeringConversion / 12;
  for (let p = 0; p < ctx.provinceCount; p++) {
    const paid = ctx.offering[p] ?? 0;
    const owner = state.provinces.ownerId[p] ?? NO_OWNER;
    if (paid <= 0 || owner === NO_OWNER) continue;
    const faith = state.polities.religion[owner] ?? 0;
    const list = pops.byProvince[p];
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const id = list[i] ?? 0;
      if (pops.religion[id] === faith) continue;
      const amount = wholePeople(state.rng, (pops.size[id] ?? 0) * rate * paid);
      planMove(ctx, id, amount, p, pops.culture[id] ?? 0, faith, pops.job[id] ?? 0);
    }
  }
  applyMoves(ctx, pops, Cause.Conversion);
}
