/**
 * Harvests (D29): once a year every province gets a harvest factor that scales its food output.
 * Factors are drawn on a coarse lon/lat grid and blended between grid points, so neighbouring
 * provinces share good and bad years (regional droughts, bumper years). Stored in SimState.
 */
import type { MapData } from '../map';
import { next } from '../rng';
import type { SimState } from '../state';
import type { System } from '../tick';
import type { PopContext } from './context';

/** Map bounds the grid covers (the map scope, D7, with a margin). */
const LON0 = -30;
const LAT0 = -15;
const LON1 = 100;
const LAT1 = 75;

/** The god famine / bumper factor on province `p` today (1 when none is active; M5). */
export function godHarvestFactor(state: SimState, p: number): number {
  return state.day < (state.provinces.godHarvestUntil[p] ?? 0)
    ? (state.provinces.godHarvest[p] ?? 1)
    : 1;
}

export function createHarvestSystem(ctx: PopContext): System {
  return {
    name: 'harvest',
    cadence: 'yearly',
    run: (state, map) => {
      drawHarvests(ctx, state, map);
    },
  };
}

export function drawHarvests(ctx: PopContext, state: SimState, map: MapData): void {
  const p = ctx.content.pops;
  const cell = p.harvestCellDegrees;
  const cols = Math.ceil((LON1 - LON0) / cell) + 1;
  const rows = Math.ceil((LAT1 - LAT0) / cell) + 1;
  const grid = new Float64Array(cols * rows);
  for (let i = 0; i < grid.length; i++) {
    const r = next(state.rng);
    grid[i] =
      r < p.harvestBadChance
        ? p.harvestBad
        : r < p.harvestBadChance + p.harvestGoodChance
          ? p.harvestGood
          : 1 + (next(state.rng) * 2 - 1) * p.harvestSpread;
  }
  const at = (c: number, r: number): number =>
    grid[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c))] ?? 1;
  for (const province of map.provinces) {
    const x = (province.lon - LON0) / cell;
    const y = (province.lat - LAT0) / cell;
    const c = Math.floor(x);
    const r = Math.floor(y);
    const fx = x - c;
    const fy = y - r;
    state.provinces.harvest[province.id] =
      at(c, r) * (1 - fx) * (1 - fy) +
      at(c + 1, r) * fx * (1 - fy) +
      at(c, r + 1) * (1 - fx) * fy +
      at(c + 1, r + 1) * fx * fy;
  }
}
