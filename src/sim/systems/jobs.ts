/**
 * Job change (DESIGN §3, D29): producers (farmers, herders, hunter-gatherers, artisans) drift
 * toward the job whose next worker adds the most value locally, but only to jobs already
 * practised in the province, so farming and crafts spread by contact. Priests, warriors and
 * chiefs stay as they are until tax and war (M4); slaves never choose (freedom: D35).
 */
import { Job, type SimState } from '../state';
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

/** Producers: food jobs and artisans (D29). */
function isProducer(ctx: PopContext, job: number): boolean {
  return job === Job.Artisan || ctx.content.pops.foodJobs[job] !== undefined;
}

function planJobChanges(ctx: PopContext, state: SimState): void {
  const { jobChangeMonthly } = ctx.content.pops;
  const { workers, income } = ctx;
  const pops = state.pops;
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
    const job = pops.job[id] ?? 0;
    if (!isProducer(ctx, job)) continue;
    const base = (pops.province[id] ?? 0) * JOB_COUNT;
    const here = income[base + job] ?? 0;
    let best = -1;
    let bestYield = here;
    for (let k = 0; k < JOB_COUNT; k++) {
      if (k === job || !isProducer(ctx, k) || (workers[base + k] ?? 0) < 1) continue;
      const y = income[base + k] ?? 0;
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
