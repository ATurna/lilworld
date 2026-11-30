/**
 * Unrest (DESIGN §3, D31): each month a pop's unrest moves `unrestMonthly` of the way toward a
 * target set by its owner: unmet needs, a culture or religion other than the owner's, tax and,
 * for slaves, bondage (D35) push it up; the province's warriors calm it (× their share of its people), and so do feasts paid
 * from the treasury (D30), the owner's techs (D34) and the province's monuments (D30). Unowned land has no owner
 * to resent, so unrest fades there. The parts are kept per province for the region panel.
 */
import { TechBonus } from '../content';
import { NO_OWNER, Job } from '../state';
import type { System } from '../tick';
import { JOB_COUNT, UNREST_PARTS, UnrestPart, type PopContext } from './context';
import { polityBonus } from './tech';

export function createUnrestSystem(ctx: PopContext): System {
  return {
    name: 'unrest',
    cadence: 'monthly',
    run: (state) => {
      const P = ctx.content.pops;
      const pops = state.pops;
      const parts = ctx.unrestParts;
      parts.fill(0);
      const tax = P.unrestTax * P.taxRate;
      for (let p = 0; p < ctx.provinceCount; p++) {
        const list = pops.byProvince[p];
        if (!list || list.length === 0) continue;
        const owner = state.provinces.ownerId[p] ?? NO_OWNER;
        const ownCulture = owner === NO_OWNER ? -1 : (state.polities.culture[owner] ?? -1);
        const ownReligion = owner === NO_OWNER ? -1 : (state.polities.religion[owner] ?? -1);
        // Warrior share from the month's economy figures (people as of the month's start).
        const people = ctx.people[p] ?? 0;
        const warriors = ctx.workers[p * JOB_COUNT + Job.Warrior] ?? 0;
        const calm = people > 0 ? (P.warriorCalm * warriors) / people : 0;
        const feast = ctx.feast[p] ?? 0;
        const tech = polityBonus(ctx.content, state, owner, TechBonus.Unrest);
        const monument = (state.provinces.monuments[p] ?? 0) * P.building.monumentCalm;
        const b = p * UNREST_PARTS;
        let total = 0;
        for (let i = 0; i < list.length; i++) {
          const id = list[i] ?? 0;
          const size = pops.size[id] ?? 0;
          total += size;
          let target = 0;
          if (owner !== NO_OWNER) {
            const hunger = P.unrestHunger * (1 - (pops.needsMet[id] ?? 1));
            const culture = pops.culture[id] === ownCulture ? 0 : P.unrestCulture;
            const religion = pops.religion[id] === ownReligion ? 0 : P.unrestReligion;
            const bondage = pops.job[id] === Job.Slave ? P.slavery.unrest : 0;
            const raw = hunger + culture + religion + tax + bondage;
            const calmed = Math.min(calm, raw);
            const feasted = Math.min(feast, raw - calmed);
            const teched = Math.min(tech, raw - calmed - feasted);
            const awed = Math.min(monument, raw - calmed - feasted - teched);
            target = Math.min(1, raw - calmed - feasted - teched - awed);
            parts[b + UnrestPart.Hunger] = (parts[b + UnrestPart.Hunger] ?? 0) + size * hunger;
            parts[b + UnrestPart.Culture] = (parts[b + UnrestPart.Culture] ?? 0) + size * culture;
            parts[b + UnrestPart.Religion] =
              (parts[b + UnrestPart.Religion] ?? 0) + size * religion;
            parts[b + UnrestPart.Tax] = (parts[b + UnrestPart.Tax] ?? 0) + size * tax;
            parts[b + UnrestPart.Bondage] = (parts[b + UnrestPart.Bondage] ?? 0) + size * bondage;
            parts[b + UnrestPart.Warriors] = (parts[b + UnrestPart.Warriors] ?? 0) - size * calmed;
            parts[b + UnrestPart.Feasts] = (parts[b + UnrestPart.Feasts] ?? 0) - size * feasted;
            parts[b + UnrestPart.Tech] = (parts[b + UnrestPart.Tech] ?? 0) - size * teched;
            parts[b + UnrestPart.Monuments] = (parts[b + UnrestPart.Monuments] ?? 0) - size * awed;
          }
          const u = pops.unrest[id] ?? 0;
          pops.unrest[id] = u + (target - u) * P.unrestMonthly;
        }
        if (total > 0)
          for (let k = 0; k < UNREST_PARTS; k++) parts[b + k] = (parts[b + k] ?? 0) / total;
      }
    },
  };
}
