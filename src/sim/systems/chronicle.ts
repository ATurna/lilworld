/**
 * Chronicle events from the economy and migration (DESIGN §9, D33). Wars and revolts log their own.
 * - Famine: a province with at least `chronicleMinPeople` whose food (share of need, after tax)
 *   falls below `famineBelow` starts a famine, logged once; it ends when food reaches
 *   `famineEndsAt`.
 * - Mass migration: on 1 Jan, a province whose net emigration over the past year reached
 *   `massMigration` of its people is logged; the yearly counts then restart.
 * - Slave trade (D35): on 1 Jan, a province whose net slave imports over the past year reached
 *   `slavery.largeTrade` of its people is logged; the yearly counts then restart.
 */
import { isYearStart } from '../calendar';
import { NO_OWNER } from '../state';
import type { System } from '../tick';
import type { PopContext } from './context';

export function createChronicleSystem(ctx: PopContext): System {
  return {
    name: 'chronicle',
    cadence: 'monthly',
    run: (state) => {
      const P = ctx.content.pops;
      const { famine, emigrants, slaveImports, ownerId } = state.provinces;
      const year = isYearStart(state.day);
      for (let p = 0; p < ctx.provinceCount; p++) {
        const people = ctx.people[p] ?? 0;
        const food = ctx.foodRatio[p] ?? 1;
        const owner = ownerId[p] ?? NO_OWNER;
        if (famine[p] === 1) {
          if (food >= P.famineEndsAt || people < P.chronicleMinPeople) famine[p] = 0;
        } else if (food < P.famineBelow && people >= P.chronicleMinPeople) {
          famine[p] = 1;
          state.events.push({
            day: state.day,
            type: 'famine',
            province: p,
            polity: owner,
            other: NO_OWNER,
          });
        }
        if (!year) continue;
        if (people >= P.chronicleMinPeople && (emigrants[p] ?? 0) >= P.massMigration * people) {
          state.events.push({
            day: state.day,
            type: 'migration',
            province: p,
            polity: owner,
            other: NO_OWNER,
          });
        }
        emigrants[p] = 0;
        if (
          people >= P.chronicleMinPeople &&
          (slaveImports[p] ?? 0) >= P.slavery.largeTrade * people
        ) {
          state.events.push({
            day: state.day,
            type: 'slave-trade',
            province: p,
            polity: owner,
            other: NO_OWNER,
          });
        }
        slaveImports[p] = 0;
      }
    },
  };
}
