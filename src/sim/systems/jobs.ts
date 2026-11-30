/**
 * Job change (DESIGN §3, D22): food workers drift toward the food job that yields more in their
 * province, but only to jobs already practised there, so farming spreads by contact. Other jobs
 * (artisans, priests, warriors, chiefs, slaves) change with the M4 economy and polities.
 */
import type { SimState } from '../state';
import { Cause } from '../ledger';
import type { System } from '../tick';
import { applyMoves, JOB_COUNT, planMove, wholePeople, type PopContext } from './context';

export function createJobSystem(ctx: PopContext): System {
  return {
    name: 'jobs',
    cadence: 'monthly',
    run: (state) => {
      planJobChanges(ctx, state);
      applyMoves(ctx, state.pops, Cause.JobChange);
    },
  };
}

function planJobChanges(ctx: PopContext, state: SimState): void {
  const { foodJobs, jobChangeMonthly } = ctx.content.pops;
  const { workers, marginal } = ctx;
  const pops = state.pops;
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
    const job = pops.job[id] ?? 0;
    if (!foodJobs[job]) continue;
    const base = (pops.province[id] ?? 0) * JOB_COUNT;
    const here = marginal[base + job] ?? 0;
    let best = -1;
    let bestYield = here;
    for (let k = 0; k < JOB_COUNT; k++) {
      if (k === job || !foodJobs[k] || (workers[base + k] ?? 0) < 1) continue;
      const y = marginal[base + k] ?? 0;
      if (y > bestYield) {
        best = k;
        bestYield = y;
      }
    }
    if (best < 0) continue;
    const gain = here > 0 ? Math.min(1, (bestYield - here) / here) : 1;
    const amount = wholePeople(state.rng, (pops.size[id] ?? 0) * jobChangeMonthly * gain);
    planMove(
      ctx,
      id,
      amount,
      pops.province[id] ?? 0,
      pops.culture[id] ?? 0,
      pops.religion[id] ?? 0,
      best,
    );
  }
}
