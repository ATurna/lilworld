/**
 * The pop systems (DESIGN §3, D22) in run order (CLAUDE.md rule 5). Harvest (yearly) and economy run first; the
 * ledger closes the month last, so after a month-start tick `last` holds that month's changes.
 */
import type { Content } from '../content';
import { createHistory, recordYear, type History } from '../history';
import { closeMonth, type Ledger } from '../ledger';
import type { System } from '../tick';
import { createAssimilationSystem } from './assimilation';
import { createPopContext, type PopContext } from './context';
import { createChronicleSystem } from './chronicle';
import { createConversionSystem } from './conversion';
import { createEconomySystem } from './economy';
import { createGrowthSystem } from './growth';
import { createHarvestSystem } from './harvest';
import { createJobSystem } from './jobs';
import { createMigrationSystem } from './migration';
import { createRevoltSystem } from './revolt';
import { createSlaverySystem } from './slavery';
import { createPlagueSystem } from './plague';
import { createTechSystem } from './tech';
import { createTreasurySystem } from './treasury';
import { createUnrestSystem } from './unrest';
import { createWarSystems } from './war';

export interface PopSystems {
  systems: System[];
  /** Why numbers change (D24); the systems write it, the region panel reads it. */
  ledger: Ledger;
  /** Yearly population samples for charts (D25). */
  history: History;
  /** This month's economy per province (D29), for the region panel. Read only. */
  economy: Readonly<PopContext>;
  /** The same context, writable, for player commands (D37). */
  context: PopContext;
}

export function createSystems(content: Content): PopSystems {
  const ctx = createPopContext(content);
  const war = createWarSystems(ctx);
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
      // Yearly, so on 1 Jan it runs before the month's economy uses the new harvest.
      createHarvestSystem(ctx),
      createEconomySystem(ctx),
      // Spends the month's treasury (D30) before anything reads needs met.
      createTreasurySystem(ctx),
      // Plague deaths (M5) before births and deaths, so growth sees who is left.
      createPlagueSystem(ctx),
      createGrowthSystem(ctx),
      createJobSystem(ctx),
      createMigrationSystem(ctx),
      createAssimilationSystem(ctx),
      createConversionSystem(ctx),
      // Unrest reads the month's needsMet; revolts read the new unrest.
      createUnrestSystem(ctx),
      createRevoltSystem(ctx),
      // Freeing, debt slavery and the slave trade (D35), once revolts have freed theirs.
      createSlaverySystem(ctx),
      // Wars are declared on 1 Jan and fought monthly, after revolts settle who owns what.
      war.declare,
      war.fight,
      // Research after borders settle, so neighbours are this month's (D34).
      createTechSystem(ctx),
      createChronicleSystem(ctx),
      ledger,
      historySystem,
    ],
    ledger: ctx.ledger,
    history,
    economy: ctx,
    context: ctx,
  };
}
