/**
 * Religion conversion (DESIGN §3–4, D19, D22): pops slowly take on their province's largest
 * religion. With migration carrying religions across borders, this is how religions spread and
 * mix: several coexist in a province while the majority slowly absorbs the rest.
 */
import type { System } from '../tick';
import type { PopContext } from './context';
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
    },
  };
}
