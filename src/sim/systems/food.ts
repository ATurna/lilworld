/**
 * Food (D22, interim until the M4 economy): farmers, herders and hunter-gatherers produce food
 * from their land with diminishing returns. Land capacity C depends on terrain; with w workers
 * (x = w / C) one more worker yields feeds × (1 − (1 − o)·min(x, 1)), falling from `feeds` on
 * empty land to `overflowYield` (o) of it once the land is full. Food per person gives
 * each province its needsMet, copied onto its pops. Runs first each month; the systems after it
 * read the figures it leaves in the context.
 */
import type { MapData } from '../map';
import type { SimState } from '../state';
import type { System } from '../tick';
import { fitContext, JOB_COUNT, type PopContext } from './context';

export function createFoodSystem(ctx: PopContext): System {
  return {
    name: 'food',
    cadence: 'monthly',
    run: (state, map) => {
      computeFood(ctx, state, map);
    },
  };
}

export function computeFood(ctx: PopContext, state: SimState, map: MapData): void {
  fitContext(ctx, map);
  const { people, needsMet, workers, capacity, marginal } = ctx;
  const params = ctx.content.pops;
  const pops = state.pops;
  people.fill(0);
  workers.fill(0);
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] !== 1) continue;
    const p = pops.province[id] ?? 0;
    const size = pops.size[id] ?? 0;
    people[p] = (people[p] ?? 0) + size;
    const k = p * JOB_COUNT + (pops.job[id] ?? 0);
    workers[k] = (workers[k] ?? 0) + size;
  }
  for (let p = 0; p < ctx.provinceCount; p++) {
    const province = map.provinces[p];
    if (!province) continue;
    let food = 0;
    for (let j = 0; j < JOB_COUNT; j++) {
      const k = p * JOB_COUNT + j;
      const f = params.foodJobs[j];
      if (!f) {
        capacity[k] = 0;
        marginal[k] = 0;
        continue;
      }
      const open = Math.max(
        0,
        1 -
          province.desert * (1 - f.desert) -
          province.mountain * (1 - f.mountain) -
          province.steppe * (1 - f.steppe),
      );
      const cap = province.areaKm2 * f.perKm2 * open + province.riverKm * f.perRiverKm;
      const w = workers[k] ?? 0;
      const o = params.overflowYield;
      capacity[k] = cap;
      if (cap <= 0) {
        marginal[k] = f.feeds * o;
        food += f.feeds * o * w;
        continue;
      }
      const x = Math.min(w / cap, 1);
      marginal[k] = f.feeds * (1 - (1 - o) * x);
      // Integral of the marginal yield from 0 to w.
      food += f.feeds * (cap * (x - ((1 - o) * x * x) / 2) + o * Math.max(0, w - cap));
    }
    const n = people[p] ?? 0;
    needsMet[p] = n > 0 ? Math.min(1, food / n) : 1;
  }
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] === 1) pops.needsMet[id] = needsMet[pops.province[id] ?? 0] ?? 0;
  }
}
