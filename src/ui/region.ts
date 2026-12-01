/**
 * Region panel data (DESIGN §3, D14, D24): a province's population by culture, religion and job,
 * each with its yearly change and the causes behind it. Pure; reads sim state and the ledger.
 */
import { TECH_BONUS_KEYS, type Content, type TechBonus as TechBonusKind } from '../sim/content';
import { provinceCultureSeries, provinceSeries, type History } from '../sim/history';
import {
  CAUSE_COUNT,
  CAUSE_NAMES,
  Dim,
  ledgerKey,
  TOTAL_KEY,
  yearlyTrend,
  type Cause,
  type Ledger,
} from '../sim/ledger';
import { formatDate } from '../sim/calendar';
import { NO_OWNER, type SimState } from '../sim/state';
import { techBonus } from '../sim/systems/tech';

export interface RegionRow {
  /** Ledger key: identifies the row across refreshes. */
  key: number;
  name: string;
  /** "#rrggbb", or '' for the total. */
  color: string;
  people: number;
  /** Smoothed change per year, and its parts (only causes with a visible effect). */
  yearly: number;
  causes: { name: string; yearly: number }[];
  /** People per history sample, for the chart (total and cultures only). */
  series?: readonly number[];
}

/**
 * Province economy (D29): harvest factor, then food, goods, tax and treasury food given (upkeep
 * top-ups and famine relief, D30) per person as shares of need.
 */
export interface ProvinceEconomy {
  harvest: number;
  food: number;
  goods: number;
  tax: number;
  relief: number;
}

/** Province unrest (D31): current average and the parts of the target it is moving toward. */
export interface ProvinceUnrest {
  level: number;
  /** Signed, in UnrestPart order (hunger, culture, religion, tax, warriors, feasts, tech, monuments, bondage). */
  parts: readonly number[];
}

const UNREST_PART_NAMES = [
  'hunger',
  'foreign culture',
  'foreign religion',
  'tax',
  'warriors',
  'feasts',
  'tech',
  'monuments',
  'bondage',
];

/** The owner's techs (D34): names of those learned since the start, and total bonuses. */
export interface ProvinceTechs {
  owner: string;
  learned: string[];
  /** Indexed by TechBonus (food, goods, warriors, tax, unrest calm). */
  bonus: readonly number[];
}

/** "Uruk techs: Irrigation, Sail · food +5% · goods +3%", or "…: only the basics". */
export function formatTechs(t: ProvinceTechs): string {
  const head = `${t.owner} techs: ${t.learned.length ? t.learned.join(', ') : 'only the basics'}`;
  const parts: string[] = [];
  t.bonus.forEach((v, i) => {
    if (v < 0.005) return;
    const pct = `${String(Math.round(v * 100))}%`;
    parts.push(i === 4 ? `unrest −${pct}` : `${TECH_BONUS_KEYS[i] ?? '?'} +${pct}`);
  });
  return parts.length ? `${head} · ${parts.join(' · ')}` : head;
}

/** "Unrest 12%, heading to 15%: hunger +8% · tax +10% · warriors −3%" (parts under 0.5% left out). */
export function formatUnrest(u: ProvinceUnrest): string {
  const pct = (x: number): string => `${String(Math.round(x * 100))}%`;
  let target = 0;
  const parts: string[] = [];
  u.parts.forEach((v, i) => {
    target += v;
    if (Math.abs(v) >= 0.005) {
      parts.push(`${UNREST_PART_NAMES[i] ?? '?'} ${v < 0 ? '−' : '+'}${pct(Math.abs(v))}`);
    }
  });
  const head = `Unrest ${pct(u.level)}, heading to ${pct(Math.max(0, target))}`;
  return parts.length ? `${head}: ${parts.join(' · ')}` : head;
}

export interface RegionSummary {
  /** Province economy as shares of need (D29); absent for the world view. */
  economy?: ProvinceEconomy;
  /** Province unrest (D31); absent for unowned land and the world view. */
  unrest?: ProvinceUnrest;
  /** The owner's techs (D34); absent for unowned land and the world view. */
  techs?: ProvinceTechs;
  /** "Monuments 2 · irrigation 3" (D30); absent when the province has neither. */
  works?: string;
  /** Active god acts (D39), e.g. "Famine until … · plague until …"; absent when none. */
  god?: string;
  /** Sim day of each history sample. */
  days: readonly number[];
  total: RegionRow;
  /** Cultures left out of `cultures`, biggest first (the world view lists only the biggest up front). */
  otherCultures?: RegionRow[];
  cultures: RegionRow[];
  religions: RegionRow[];
  jobs: RegionRow[];
}

export function regionSummary(
  state: SimState,
  content: Content,
  ledger: Ledger,
  history: History,
  province: number,
  economy?: ProvinceEconomy,
  unrest?: ProvinceUnrest,
): RegionSummary {
  const pops = state.pops;
  const list = pops.byProvince[province] ?? [];
  const sums = new Map<number, number>();
  let total = 0;
  for (const id of list) {
    const size = pops.size[id] ?? 0;
    total += size;
    for (const key of [
      ledgerKey(Dim.Culture, pops.culture[id] ?? 0),
      ledgerKey(Dim.Religion, pops.religion[id] ?? 0),
      ledgerKey(Dim.Job, pops.job[id] ?? 0),
    ]) {
      sums.set(key, (sums.get(key) ?? 0) + size);
    }
  }
  const row = (key: number, name: string, color: string, people: number): RegionRow =>
    makeRow(key, name, color, people, yearlyTrend(ledger, province, key));
  const rows = (dim: Dim, records: readonly { name: string; color: string }[]): RegionRow[] => {
    const out: RegionRow[] = [];
    records.forEach((r, id) => {
      const key = ledgerKey(dim, id);
      const people = sums.get(key) ?? 0;
      if (people >= 0.5) out.push(row(key, r.name, r.color, people));
    });
    return out.sort((a, b) => b.people - a.people || a.key - b.key);
  };
  const owner = state.provinces.ownerId[province] ?? NO_OWNER;
  const mask = owner === NO_OWNER ? 0 : (state.polities.techs[owner] ?? 0);
  const techList = content.tech.techs;
  const techs: ProvinceTechs | undefined =
    owner === NO_OWNER
      ? undefined
      : {
          owner: state.polities.name[owner] ?? '?',
          learned: techList
            .filter((t, i) => !t.start && (mask & (1 << i)) !== 0)
            .map((t) => t.name),
          bonus: TECH_BONUS_KEYS.map((_, k) => techBonus(techList, mask, k as TechBonusKind)),
        };
  const monuments = state.provinces.monuments[province] ?? 0;
  const irrigation = state.provinces.irrigation[province] ?? 0;
  const works =
    monuments + irrigation > 0
      ? `Monuments ${String(monuments)} · irrigation ${String(irrigation)}`
      : undefined;
  const god = godStatus(state, province);
  const cultures = rows(Dim.Culture, content.cultures);
  for (const c of cultures)
    c.series = provinceCultureSeries(history, province, c.key - ledgerKey(Dim.Culture, 0));
  return {
    ...(economy ? { economy } : {}),
    ...(unrest ? { unrest } : {}),
    ...(techs ? { techs } : {}),
    ...(works ? { works } : {}),
    ...(god ? { god } : {}),
    days: history.days,
    total: {
      ...row(TOTAL_KEY, 'Population', '', total),
      series: provinceSeries(history, province),
    },
    cultures,
    religions: rows(Dim.Religion, content.religions),
    jobs: rows(Dim.Job, content.jobs),
  };
}

/** God acts still in effect on a province (D38): harvest change, plague, immunity; or undefined. */
export function godStatus(state: SimState, province: number): string | undefined {
  const pv = state.provinces;
  const parts: string[] = [];
  const harvestUntil = pv.godHarvestUntil[province] ?? 0;
  if (state.day < harvestUntil) {
    const kind = (pv.godHarvest[province] ?? 1) < 1 ? 'Famine' : 'Bumper harvest';
    parts.push(`${kind} until ${formatDate(harvestUntil)}`);
  }
  const plague = pv.plagueUntil[province] ?? 0;
  const immune = pv.immuneUntil[province] ?? 0;
  if (state.day < plague) parts.push(`plague until ${formatDate(plague)}`);
  else if (state.day < immune) parts.push(`immune to plague until ${formatDate(immune)}`);
  if (parts.length === 0) return undefined;
  const text = parts.join(' · ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A row from its yearly trend per cause; only causes with a visible effect are listed. */
export function makeRow(
  key: number,
  name: string,
  color: string,
  people: number,
  trend: readonly number[],
): RegionRow {
  const causes: RegionRow['causes'] = [];
  let yearly = 0;
  for (let c = 0; c < CAUSE_COUNT; c++) {
    const v = trend[c] ?? 0;
    yearly += v;
    if (Math.abs(v) >= 0.5) causes.push({ name: CAUSE_NAMES[c as Cause], yearly: v });
  }
  return { key, name, color, people, yearly, causes };
}

/** "12,345". */
export function formatPeople(n: number): string {
  return Math.round(n).toLocaleString('en');
}

/** "+120/yr", "−35/yr", "±0/yr" (true minus sign). */
export function formatChange(perYear: number): string {
  const r = Math.round(perYear);
  if (r === 0) return '±0/yr';
  return `${r > 0 ? '+' : '−'}${Math.abs(r).toLocaleString('en')}/yr`;
}
