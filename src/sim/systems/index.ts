/** The pop systems (DESIGN §3, D22) in run order (CLAUDE.md rule 5). Food must run first. */
import type { Content } from '../content';
import type { System } from '../tick';
import { createAssimilationSystem } from './assimilation';
import { createPopContext } from './context';
import { createConversionSystem } from './conversion';
import { createFoodSystem } from './food';
import { createGrowthSystem } from './growth';
import { createJobSystem } from './jobs';
import { createMigrationSystem } from './migration';

export function createSystems(content: Content): System[] {
  const ctx = createPopContext(content);
  return [
    createFoodSystem(ctx),
    createGrowthSystem(ctx),
    createJobSystem(ctx),
    createMigrationSystem(ctx),
    createAssimilationSystem(ctx),
    createConversionSystem(ctx),
  ];
}
