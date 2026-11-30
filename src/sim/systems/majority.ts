/**
 * Shared by assimilation and conversion (D22): each pop drifts toward its province's largest
 * culture (or religion), at a yearly rate scaled by that majority's share of the province.
 */
import { Cause } from '../ledger';
import type { SimState } from '../state';
import { applyMoves, planMove, wholePeople, type PopContext } from './context';

export interface MajorityDrift {
  /** Culture or religion id of a pop. */
  field: (state: SimState) => Uint16Array;
  /** Yearly rate for a pop of `from` drifting to `to`. */
  yearlyRate: (from: number, to: number) => number;
  /** True to drift culture, false to drift religion. */
  culture: boolean;
}

export function runMajorityDrift(
  ctx: PopContext,
  state: SimState,
  drift: MajorityDrift,
  totals: Float64Array,
): void {
  const pops = state.pops;
  const values = drift.field(state);
  for (let p = 0; p < pops.byProvince.length; p++) {
    const list = pops.byProvince[p];
    if (!list || list.length < 2) continue;
    let people = 0;
    for (const id of list) {
      const v = values[id] ?? 0;
      const size = pops.size[id] ?? 0;
      totals[v] = (totals[v] ?? 0) + size;
      people += size;
    }
    let major = -1;
    for (const id of list) {
      const v = values[id] ?? 0;
      if (
        major < 0 ||
        (totals[v] ?? 0) > (totals[major] ?? 0) ||
        ((totals[v] ?? 0) === (totals[major] ?? 0) && v < major)
      ) {
        major = v;
      }
    }
    const share = people > 0 ? (totals[major] ?? 0) / people : 0;
    for (const id of list) totals[values[id] ?? 0] = 0;
    for (const id of list) {
      const v = values[id] ?? 0;
      if (v === major) continue;
      const monthly = (drift.yearlyRate(v, major) * share) / 12;
      const amount = wholePeople(state.rng, (pops.size[id] ?? 0) * monthly);
      planMove(
        ctx,
        id,
        amount,
        p,
        drift.culture ? major : (pops.culture[id] ?? 0),
        drift.culture ? (pops.religion[id] ?? 0) : major,
        pops.job[id] ?? 0,
      );
    }
  }
  applyMoves(ctx, pops, drift.culture ? Cause.Assimilation : Cause.Conversion);
}
