/**
 * Plague (god tool, M5): while a province's plague rages (day < plagueUntil) every pop loses
 * `plagueMonthlyDeaths` of its people a month, and the plague spreads to each land or sea neighbour
 * with `plagueSpread` a month unless that neighbour is immune. A province is immune for
 * `immuneDays` after its outbreak ends, so outbreaks burn out.
 */
import type { MapData } from '../map';
import { Cause, recordPop } from '../ledger';
import { next } from '../rng';
import { removePop, type SimState } from '../state';
import type { System } from '../tick';
import type { PopContext } from './context';

export function createPlagueSystem(ctx: PopContext): System {
  // Provinces infected this month; they start after the loop so a plague moves one step a month.
  const caught: number[] = [];
  return {
    name: 'plague',
    cadence: 'monthly',
    run: (state, map) => {
      runPlague(ctx, state, map, caught);
    },
  };
}

/** Starts an outbreak in province `p` today (restarting one already there). */
export function startPlague(ctx: PopContext, state: SimState, p: number): void {
  const g = ctx.content.pops.god;
  const until = state.day + g.plagueDays;
  state.provinces.plagueUntil[p] = until;
  state.provinces.immuneUntil[p] = until + g.immuneDays;
}

function runPlague(ctx: PopContext, state: SimState, map: MapData, caught: number[]): void {
  const g = ctx.content.pops.god;
  const { plagueUntil, immuneUntil } = state.provinces;
  const pops = state.pops;
  caught.length = 0;
  for (let p = 0; p < plagueUntil.length; p++) {
    if (state.day >= (plagueUntil[p] ?? 0)) continue;
    const list = pops.byProvince[p];
    if (list) {
      // Backwards: removing a pop edits the province's list.
      for (let i = list.length - 1; i >= 0; i--) {
        const id = list[i] ?? 0;
        const before = pops.size[id] ?? 0;
        const size = before * (1 - g.plagueMonthlyDeaths);
        const after = size < 1 ? 0 : size;
        const c = pops.culture[id] ?? 0;
        const r = pops.religion[id] ?? 0;
        const j = pops.job[id] ?? 0;
        recordPop(ctx.ledger, p, c, r, j, Cause.Plague, after - before);
        if (size < 1) removePop(pops, id);
        else pops.size[id] = size;
      }
    }
    const province = map.provinces[p];
    if (!province) continue;
    for (let s = 0; s < 2; s++) {
      for (const to of s === 1 ? province.seaNeighbours : province.neighbours) {
        if (state.day < (immuneUntil[to] ?? 0)) continue;
        if (next(state.rng) < g.plagueSpread) {
          caught.push(to);
          // Immune at once, so it is caught only once this month.
          immuneUntil[to] = state.day + 1;
        }
      }
    }
  }
  for (let i = 0; i < caught.length; i++) startPlague(ctx, state, caught[i] ?? 0);
}
