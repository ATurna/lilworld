/**
 * Growth (DESIGN §3, D22, D29): births and deaths per pop. Fed pops grow slowly
 * (birthRate − deathRate a year); a food shortage for the pop's job adds deaths (a goods
 * shortage lowers needsMet but doesn't kill). Priests, warriors and chiefs use their province's
 * average food instead, so their share holds steady; slaves eat last, so famine hits them first
 * (D35). Pops below one person die out.
 */
import { Cause, recordPop } from '../ledger';
import { Job, removePop } from '../state';
import type { System } from '../tick';
import { JOB_COUNT, type PopContext } from './context';

/** Jobs that keep a set share of their province; tax, war and treasury spending drive them (M4). */
const HELD_SHARE: ReadonlySet<number> = new Set([Job.Priest, Job.Warrior, Job.Chief]);

export function createGrowthSystem(ctx: PopContext): System {
  return {
    name: 'growth',
    cadence: 'monthly',
    run: (state) => {
      const { birthRate, deathRate, hungerDeathRate } = ctx.content.pops;
      const pops = state.pops;
      for (let id = 0; id < pops.length; id++) {
        if (pops.alive[id] !== 1) continue;
        const before = pops.size[id] ?? 0;
        const births = (before * birthRate) / 12;
        const p0 = pops.province[id] ?? 0;
        const job = pops.job[id] ?? 0;
        // Priests, warriors and chiefs hold their share of the province (D29): they grow
        // and die at its average rate, so being fed first (or last) doesn't change their numbers.
        const fed = HELD_SHARE.has(job)
          ? (ctx.avgFed[p0] ?? 1)
          : (ctx.jobFed[p0 * JOB_COUNT + job] ?? 1);
        const dying = deathRate + hungerDeathRate * (1 - fed);
        const size = before + births - (before * dying) / 12;
        const p = pops.province[id] ?? 0;
        const c = pops.culture[id] ?? 0;
        const r = pops.religion[id] ?? 0;
        const j = pops.job[id] ?? 0;
        // Deaths are whatever makes the books balance (all of it when the pop dies out).
        const after = size < 1 ? 0 : size;
        recordPop(ctx.ledger, p, c, r, j, Cause.Births, births);
        recordPop(ctx.ledger, p, c, r, j, Cause.Deaths, after - before - births);
        if (size < 1) removePop(pops, id);
        else pops.size[id] = size;
      }
    },
  };
}
