/**
 * Growth (DESIGN §3, D22): births and deaths per pop from its needsMet. Fed pops grow slowly
 * (birthRate − deathRate a year); hunger adds deaths. Pops below one person die out.
 */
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
        const yearly = birthRate - deathRate - hungerDeathRate * (1 - (pops.needsMet[id] ?? 0));
        const size = (pops.size[id] ?? 0) * (1 + yearly / 12);
        if (size < 1) removePop(pops, id);
        else pops.size[id] = size;
      }
    },
  };
}
