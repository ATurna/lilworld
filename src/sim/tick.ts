/**
 * Tick loop (DESIGN §2): one tick = one day. Systems run in the fixed order of SYSTEMS, each at
 * its cadence. A tick processes the current day, then advances it, so the very first tick
 * (1 Jan 3500 BCE) runs daily, monthly and yearly systems.
 */
import { isMonthStart, isYearStart } from './calendar';
import type { MapData } from './map';
import type { SimState } from './state';

export type Cadence = 'daily' | 'monthly' | 'yearly';

export interface System {
  readonly name: string;
  readonly cadence: Cadence;
  run(state: SimState, map: MapData): void;
}

/** All systems, in run order (CLAUDE.md rule 5). Added as mechanics land (M3+). */
export const SYSTEMS: readonly System[] = [];

export function tick(state: SimState, map: MapData, systems: readonly System[] = SYSTEMS): void {
  const month = isMonthStart(state.day);
  const year = isYearStart(state.day);
  for (const system of systems) {
    if (
      system.cadence === 'daily' ||
      (system.cadence === 'monthly' && month) ||
      (system.cadence === 'yearly' && year)
    ) {
      system.run(state, map);
    }
  }
  state.day++;
}
