/**
 * The pop systems (DESIGN §3, D22) in run order (CLAUDE.md rule 5). Food must run first; the
 * ledger closes the month last, so after a month-start tick `last` holds that month's changes.
 */
import type { Content } from '../content';
import { createHistory, recordYear, type History } from '../history';
import { closeMonth, type Ledger } from '../ledger';
import type { System } from '../tick';
import { createAssimilationSystem } from './assimilation';
import { createPopContext } from './context';
import { createConversionSystem } from './conversion';
import { createFoodSystem } from './food';
import { createGrowthSystem } from './growth';
import { createJobSystem } from './jobs';
import { createMigrationSystem } from './migration';

export interface PopSystems {
  systems: System[];
  /** Why numbers change (D24); the systems write it, the region panel reads it. */
  ledger: Ledger;
  /** Yearly population samples for charts (D25). */
  history: History;
}

export function createSystems(content: Content): PopSystems {
  const ctx = createPopContext(content);
  const ledger: System = {
    name: 'ledger',
    cadence: 'monthly',
    run: () => {
      closeMonth(ctx.ledger);
    },
  };
  const history = createHistory();
  const historySystem: System = {
    name: 'history',
    cadence: 'yearly',
    run: (state, map) => {
      recordYear(history, state, map.provinces.length, content.cultures.length);
    },
  };
  return {
    systems: [
      createFoodSystem(ctx),
      createGrowthSystem(ctx),
      createJobSystem(ctx),
      createMigrationSystem(ctx),
      createAssimilationSystem(ctx),
      createConversionSystem(ctx),
      ledger,
      historySystem,
    ],
    ledger: ctx.ledger,
    history,
  };
}
