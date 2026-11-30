/**
 * Assimilation (DESIGN §3, D22): pops slowly take on their province's largest culture, faster
 * within the same culture group. Until polities exist (M4) the pull is the local majority, not an
 * owner's culture.
 */
import type { System } from '../tick';
import type { PopContext } from './context';
import { runMajorityDrift, type MajorityDrift } from './majority';

export function createAssimilationSystem(ctx: PopContext): System {
  const { cultures, pops: params } = ctx.content;
  const totals = new Float64Array(cultures.length);
  const drift: MajorityDrift = {
    field: (state) => state.pops.culture,
    culture: true,
    yearlyRate: (from, to) =>
      params.assimilationYearly *
      (cultures[from]?.group === cultures[to]?.group ? params.assimilationSameGroupFactor : 1),
  };
  return {
    name: 'assimilation',
    cadence: 'monthly',
    run: (state) => {
      runMajorityDrift(ctx, state, drift, totals);
    },
  };
}
