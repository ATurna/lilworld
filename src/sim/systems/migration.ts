/**
 * Migration (DESIGN §3, D22, D29): people move to the neighbouring province with the best
 * prospects for their job (needs met there × output of one more worker for producers; needs met
 * alone for other jobs). Sea
 * crossings and desert destinations slow it; empty land counts as fully fed, so it draws settlers.
 * Slaves don't migrate.
 */
import type { MapData } from '../map';
import { Job, type SimState } from '../state';
import { Cause } from '../ledger';
import type { System } from '../tick';
import { applyMoves, JOB_COUNT, planMove, wholePeople, type PopContext } from './context';

export function createMigrationSystem(ctx: PopContext): System {
  return {
    name: 'migration',
    cadence: 'monthly',
    run: (state, map) => {
      planMigration(ctx, state, map);
      applyMoves(ctx, state.pops, Cause.Migration, state.provinces.emigrants);
    },
  };
}

function prospects(ctx: PopContext, province: number, job: number): number {
  const k = province * JOB_COUNT + job;
  const met = ctx.jobNeeds[k] ?? 0;
  // Producers also weigh what one more worker makes there (free land, scarce goods).
  return job === Job.Artisan || ctx.content.pops.foodJobs[job] ? met * (ctx.marginal[k] ?? 0) : met;
}

function planMigration(ctx: PopContext, state: SimState, map: MapData): void {
  const { migrationMonthly, migrationMinGain, migrationSeaFactor, migrationDesertFactor } =
    ctx.content.pops;
  const pops = state.pops;
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
    const job = pops.job[id] ?? 0;
    if (job === Job.Slave) continue;
    const from = pops.province[id] ?? 0;
    const province = map.provinces[from];
    if (!province) continue;
    const here = Math.max(prospects(ctx, from, job), 1e-9);
    let best = -1;
    let bestRate = 0;
    for (let s = 0; s < 2; s++) {
      const sea = s === 1;
      for (const to of sea ? province.seaNeighbours : province.neighbours) {
        const gain = (prospects(ctx, to, job) - here) / here;
        if (gain < migrationMinGain) continue;
        const rate =
          migrationMonthly *
          Math.min(1, gain) *
          (sea ? migrationSeaFactor : 1) *
          (1 - migrationDesertFactor * (map.provinces[to]?.desert ?? 0));
        if (rate > bestRate) {
          best = to;
          bestRate = rate;
        }
      }
    }
    if (best < 0) continue;
    const amount = wholePeople(state.rng, (pops.size[id] ?? 0) * bestRate);
    planMove(ctx, id, amount, best, pops.culture[id] ?? 0, pops.religion[id] ?? 0, job);
  }
}

/**
 * God tool (M5): `waveShare` of every non-slave pop in province `p` leaves at once for the
 * neighbour with the best prospects for its job (sea and desert weighted as in migration; the
 * first land neighbour if none is better). Counted as migration, so mass emigration is logged.
 */
export function migrationWave(ctx: PopContext, state: SimState, map: MapData, p: number): void {
  const { migrationSeaFactor, migrationDesertFactor, god } = ctx.content.pops;
  const province = map.provinces[p];
  const pops = state.pops;
  const list = pops.byProvince[p];
  if (!province || !list) return;
  for (let i = 0; i < list.length; i++) {
    const id = list[i] ?? 0;
    const job = pops.job[id] ?? 0;
    if (job === Job.Slave) continue;
    let best = -1;
    let bestScore = -1;
    for (let s = 0; s < 2; s++) {
      const sea = s === 1;
      for (const to of sea ? province.seaNeighbours : province.neighbours) {
        const score =
          prospects(ctx, to, job) *
          (sea ? migrationSeaFactor : 1) *
          (1 - migrationDesertFactor * (map.provinces[to]?.desert ?? 0));
        if (score > bestScore) {
          best = to;
          bestScore = score;
        }
      }
    }
    if (best < 0) return;
    const amount = wholePeople(state.rng, (pops.size[id] ?? 0) * god.waveShare);
    planMove(ctx, id, amount, best, pops.culture[id] ?? 0, pops.religion[id] ?? 0, job);
  }
  applyMoves(ctx, pops, Cause.Migration, state.provinces.emigrants);
}
