/**
 * Growth (DESIGN §3, D22): births and deaths per pop from its needsMet. Fed pops grow slowly
 * (birthRate − deathRate a year); hunger adds deaths. Pops below one person die out.
 */
import { Cause, recordPop } from '../ledger';
import { removePop } from '../state';
import type { System } from '../tick';
import type { PopContext } from './context';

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
        const dying = deathRate + hungerDeathRate * (1 - (pops.needsMet[id] ?? 0));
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
