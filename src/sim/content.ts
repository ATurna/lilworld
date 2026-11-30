/**
 * Static content (DESIGN §3–4, D8, D19): culture groups, cultures, religions and jobs from
 * `src/data/*.json`, validated on load (CLAUDE.md rule 4). A record's index is its numeric id, as
 * stored on pops.
 */
import culturesJson from '../data/cultures.json';
import jobsJson from '../data/jobs.json';
import namesJson from '../data/names.json';
import politiesJson from '../data/polities.json';
import popsJson from '../data/pops.json';
import religionsJson from '../data/religions.json';
import startJson from '../data/start.json';
import techsJson from '../data/techs.json';
import { Job, PolityKind } from './state';

export interface CultureGroup {
  readonly key: string;
  readonly name: string;
  /** "#rrggbb". */
  readonly color: string;
}

export interface Culture {
  readonly key: string;
  readonly name: string;
  /** Index into Content.cultureGroups. */
  readonly group: number;
  readonly color: string;
  /** Starting religion: index into Content.religions. */
  readonly religion: number;
  /** Starting way of life: index into Content.start.lifestyles. */
  readonly lifestyle: number;
  /** Homeland points [lon, lat]; the culture spreads out from the provinces nearest them (D21). */
  readonly anchors: readonly (readonly [number, number])[];
  /** True if the name is attested (historically or in legend); false if invented (D4). */
  readonly historical: boolean;
  /** Where the culture lives and what it is based on. */
  readonly note: string;
}

export interface Religion {
  readonly key: string;
  readonly name: string;
  readonly color: string;
  readonly note: string;
}

export interface JobInfo {
  readonly key: string;
  readonly name: string;
  readonly color: string;
}

/** A way of life: starting density and job mix (D21). */
export interface Lifestyle {
  readonly key: string;
  readonly name: string;
  /** People per km² of open land. */
  readonly density: number;
  /** Extra people per km of major river. */
  readonly riverPerKm: number;
  /** Share of people per job, indexed by Job code; sums to 1. */
  readonly jobs: readonly number[];
}

/** Starting-world parameters (`start.json`, D21). */
export interface StartParams {
  readonly lifestyles: readonly Lifestyle[];
  /** Density multipliers for desert and mountain land. */
  readonly desertDensity: number;
  readonly mountainDensity: number;
  /** Extra spread cost per unit of desert/mountain share, and multiplier for sea crossings. */
  readonly desertCost: number;
  readonly mountainCost: number;
  readonly seaCost: number;
  /** A second culture gets a minority share where it is within this many km of the winner. */
  readonly minorityKm: number;
  /** Minority share when both cultures are equally close; falls linearly to 0 at minorityKm. */
  readonly maxMinorityShare: number;
}

/** How a food job uses land (D22). */
export interface FoodJob {
  /** Food per worker (1 feeds one person) while the land isn't full. */
  readonly feeds: number;
  /** Workers the land holds per km² of open land and per km of major river. */
  readonly perKm2: number;
  readonly perRiverKm: number;
  /** How much desert, mountain and steppe land counts compared with open land (steppe may exceed 1). */
  readonly desert: number;
  readonly mountain: number;
  readonly steppe: number;
}

/** Monthly pop system parameters (`pops.json`, D22). Rates are fractions of people. */
export interface PopParams {
  /** Food jobs, indexed by Job code (undefined for jobs that grow no food). */
  readonly foodJobs: readonly (FoodJob | undefined)[];
  /** Output of one more worker once the land is full, as a share of `feeds` (D22). */
  readonly overflowYield: number;
  /** Yearly births and deaths when fed; extra deaths per unit of unmet needs. */
  readonly birthRate: number;
  readonly deathRate: number;
  readonly hungerDeathRate: number;
  readonly jobChangeMonthly: number;
  readonly migrationMonthly: number;
  /** Smallest relative gain in prospects that makes people move. */
  readonly migrationMinGain: number;
  readonly migrationSeaFactor: number;
  /** Desert share of the destination cuts migration by up to this much. */
  readonly migrationDesertFactor: number;
  readonly assimilationYearly: number;
  readonly assimilationSameGroupFactor: number;
  readonly conversionYearly: number;
  /** Pop cap per province (D27): moves that would create a pop beyond it wait. */
  readonly maxPopsPerProvince: number;
  /** Economy (D29). Share of needs that is food (the rest is goods). */
  readonly foodNeedWeight: number;
  /** Goods one artisan makes; one person needs one. */
  readonly goodsPerArtisan: number;
  /** Value of a unit beyond needs, as a share of its value when scarce. */
  readonly foodSurplusValue: number;
  readonly goodsSurplusValue: number;
  /** Consumption weight per Job code (chiefs take more, slaves less). */
  readonly shares: readonly number[];
  /** Yearly harvest (D29): grid cell size in degrees and the distribution of cell factors. */
  readonly harvestCellDegrees: number;
  readonly harvestSpread: number;
  readonly harvestBadChance: number;
  readonly harvestBad: number;
  readonly harvestGoodChance: number;
  readonly harvestGood: number;
  /** How much river-fed farmland is shielded from the harvest swing (0–1; irrigation, floods). */
  readonly harvestRiverDamping: number;
  /** Share of an owned province's food and goods that goes to its owner's treasury (D31). */
  readonly taxRate: number;
  /**
   * Unrest (D31): share of the gap to its target closed each month; target weights for unmet
   * needs, culture and religion other than the owner's, and tax (× taxRate); warriors calm it by
   * this much × their share of the province's people.
   */
  readonly unrestMonthly: number;
  readonly unrestHunger: number;
  readonly unrestCulture: number;
  readonly unrestReligion: number;
  readonly unrestTax: number;
  readonly warriorCalm: number;
  /**
   * Treasury spending (D30), in food-equivalent units (one feeds a person for a month): pay per
   * warrior; monthly share of unpaid warriors who go back to farming; feasts in provinces whose
   * average unrest is at least `feastAbove`, costing `feastCost` per person and taking `feastCalm`
   * off the unrest target; offerings cost `offeringCost` per person and, fully paid, convert pops
   * to the owner's religion at `offeringConversion` a year.
   */
  readonly warriorUpkeep: number;
  readonly unpaidDesertion: number;
  readonly feastAbove: number;
  readonly feastCost: number;
  readonly feastCalm: number;
  readonly offeringCost: number;
  readonly offeringConversion: number;
  /** Monuments and irrigation works (D30): see `treasury.building` in pops.json. */
  readonly building: BuildingParams;
  /**
   * Revolts (D31): a province whose average unrest is at least `revoltThreshold` rises with this
   * monthly chance. Rebels (size × unrest) fight its warriors (× warriorStrength); crushed rebels
   * lose `revoltCrushedDeaths` × unrest of their people and keep `revoltCrushedUnrest` of it.
   */
  readonly revoltThreshold: number;
  readonly revoltMonthly: number;
  readonly warriorStrength: number;
  readonly revoltCrushedDeaths: number;
  readonly revoltCrushedUnrest: number;
  /** Wars (D32): see `war` in pops.json and systems/war.ts. */
  readonly war: WarParams;
  /** Slavery and the slave trade (D35): see `slavery` in pops.json and systems/slavery.ts. */
  readonly slavery: SlaveryParams;
  /** God tools (M5): see `god` in pops.json and sim/commands. */
  readonly god: GodParams;
  /**
   * Chronicle events (D33): provinces with at least `minPeople`. A famine begins when food falls
   * below `famineBelow` of need and ends at `famineEndsAt`; mass migration when net emigration in a
   * year reaches `massMigration` of the people. Raids are logged only when they carry off at least
   * `raidMinPeople`, monuments only from level `monumentMinLevel` (D40).
   */
  readonly chronicleMinPeople: number;
  readonly famineBelow: number;
  readonly famineEndsAt: number;
  readonly massMigration: number;
  readonly raidMinPeople: number;
  readonly monumentMinLevel: number;
}

export interface GodParams {
  readonly famineHarvest: number;
  readonly bumperHarvest: number;
  readonly harvestDays: number;
  readonly plagueDays: number;
  readonly plagueMonthlyDeaths: number;
  readonly plagueSpread: number;
  readonly immuneDays: number;
  readonly waveShare: number;
}

export interface BuildingParams {
  /** Highest level of each work in a province. */
  readonly maxLevel: number;
  /** Farmland crowding (farmers ÷ farmer capacity) at which a province is worth irrigating. */
  readonly irrigateAbove: number;
  /** A polity builds only with more than this many months of upkeep left in its treasury. */
  readonly reserveMonths: number;
  /** Cost per person in the province × the level being built. */
  readonly irrigationCost: number;
  readonly monumentCost: number;
  /** Per irrigation level: share added to farmer land capacity; share of farmland shielded from
   * the harvest swing as if river-fed. */
  readonly irrigationCapacity: number;
  readonly irrigationShield: number;
  /** Monthly upkeep per irrigation level per person; monthly chance (× unpaid share) to lose one. */
  readonly irrigationUpkeep: number;
  readonly irrigationDecay: number;
  /** The same for monuments. */
  readonly monumentUpkeep: number;
  readonly monumentDecay: number;
  /** Irrigation levels lost when a province is captured in war. */
  readonly captureLoss: number;
  /** Per monument level: taken off the unrest target. */
  readonly monumentCalm: number;
}

export interface WarParams {
  /** Smallest strength ratio (attacker / defender) to declare; yearly chance at that ratio. */
  readonly minRatio: number;
  readonly yearlyChance: number;
  /** Target weight against a polity of the same culture / same culture group (others 1). */
  readonly sameCultureBias: number;
  readonly sameGroupBias: number;
  /** Share of the attacker's strength at the front; of the defender's strength outside the attacked province. */
  readonly frontShare: number;
  readonly defenderReserve: number;
  /** Share of the fighting warriors killed per battle. */
  readonly loserCasualties: number;
  readonly winnerCasualties: number;
  /** Captured province: share of people killed, share of foreign pops enslaved, unrest added. */
  readonly sackDeaths: number;
  readonly enslaved: number;
  readonly conquestUnrest: number;
  /** Peace after this many captures, when a side falls below this share of its warriors, or after this many years. */
  readonly maxCaptures: number;
  readonly exhaustion: number;
  readonly maxYears: number;
}

export interface SlaveryParams {
  /** A slave's output as a share of a free worker's. */
  readonly output: number;
  /** Monthly share of hungry producers (× food shortfall) sold into slavery in owned provinces. */
  readonly debtMonthly: number;
  /** Monthly share of a pop's slaves traded (× min(1, gain)); least gain; factor for sea routes. */
  readonly tradeMonthly: number;
  readonly tradeMinGain: number;
  readonly tradeSeaFactor: number;
  /** Treasury cost per slave bought. */
  readonly price: number;
  /** Yearly net imports, as a share of a province's people, logged in the chronicle. */
  readonly largeTrade: number;
  readonly manumissionMonthly: number;
  /** Added to a slave's unrest target. */
  readonly unrest: number;
  /** Raids: yearly chance; least front ÷ defence; share of foreign non-warriors carried off. */
  readonly raidYearlyChance: number;
  readonly raidMinRatio: number;
  readonly raidTaken: number;
}

/** A historically attested starting polity, placed by hand (D28). */
export interface NotablePolity {
  readonly name: string;
  readonly kind: PolityKind;
  /** Site; the polity's capital is the province with the nearest centre. */
  readonly lon: number;
  readonly lat: number;
  readonly note: string;
}

/** Starting polities (`polities.json`, D28). */
export interface PolityParams {
  readonly notable: readonly NotablePolity[];
  /** Target provinces for generated chiefdoms and tribes (city-states hold one). */
  readonly chiefdomSize: number;
  readonly tribeSize: number;
  /** Least people per km² for a province to join (or found) a chiefdom or tribe. */
  readonly chiefdomMinDensity: number;
  readonly tribeMinDensity: number;
}

/** Syllables for generated names, per culture group (`names.json`, D28). */
export interface NameParts {
  readonly start: readonly string[];
  readonly middle: readonly string[];
  readonly end: readonly string[];
}

/** Tech bonus kinds (D34), the order of `Tech.bonus`. */
export const TechBonus = { Food: 0, Goods: 1, Warriors: 2, Tax: 3, Unrest: 4 } as const;
export type TechBonus = (typeof TechBonus)[keyof typeof TechBonus];
export const TECH_BONUS_KEYS = ['food', 'goods', 'warriors', 'tax', 'unrest'] as const;

/** A technology (DESIGN §8, D11, D34). A record's index is its bit in a polity's tech mask. */
export interface Tech {
  readonly key: string;
  readonly name: string;
  /** Known by everyone at the start (no cost, no bonus). */
  readonly start: boolean;
  /** Mask of the techs it needs. */
  readonly requires: number;
  readonly cost: number;
  /** Culture group ids that can invent it; empty = anyone. Others only adopt it from neighbours. */
  readonly inventedBy: readonly number[];
  /** Needs an owned province within `tinHops` of a tin site. */
  readonly needsTin: boolean;
  /** Indexed by TechBonus. */
  readonly bonus: readonly number[];
}

/** Technology parameters (`techs.json`, D34). */
export interface TechParams {
  readonly techs: readonly Tech[];
  /** Mask of the start techs. */
  readonly startMask: number;
  readonly perPerson: number;
  readonly perSpecialist: number;
  readonly neighbourFactor: number;
  readonly tinHops: number;
  /** Tech ids needed to build irrigation works and monuments (D30). */
  readonly irrigationTech: number;
  readonly monumentTech: number;
  readonly tinSites: readonly {
    readonly name: string;
    readonly lon: number;
    readonly lat: number;
  }[];
}

export interface Content {
  readonly cultureGroups: readonly CultureGroup[];
  readonly cultures: readonly Culture[];
  readonly religions: readonly Religion[];
  /** Indexed by Job code. */
  readonly jobs: readonly JobInfo[];
  readonly start: StartParams;
  readonly pops: PopParams;
  readonly polities: PolityParams;
  /** Indexed by culture group id. */
  readonly names: readonly NameParts[];
  readonly tech: TechParams;
}

export interface RawContent {
  cultures: unknown;
  religions: unknown;
  jobs: unknown;
  start: unknown;
  pops: unknown;
  polities: unknown;
  names: unknown;
  techs: unknown;
}

/** Culture and religion ids are stored as Uint16 on pops. */
const MAX_IDS = 0x10000;
const KEY = /^[a-z][a-z0-9_]*$/;
const COLOR = /^#[0-9a-f]{6}$/;
/** Job keys in Job code order. */
const JOB_KEYS: Record<Job, string> = {
  [Job.Farmer]: 'farmer',
  [Job.Herder]: 'herder',
  [Job.HunterGatherer]: 'hunter_gatherer',
  [Job.Artisan]: 'artisan',
  [Job.Warrior]: 'warrior',
  [Job.Priest]: 'priest',
  [Job.Chief]: 'chief',
  [Job.Slave]: 'slave',
};

/** The shipped content, validated. */
export function loadContent(): Content {
  return parseContent({
    cultures: culturesJson,
    religions: religionsJson,
    jobs: jobsJson,
    start: startJson,
    pops: popsJson,
    polities: politiesJson,
    names: namesJson,
    techs: techsJson,
  });
}

/** Validates raw content; throws with the file and record at fault. */
export function parseContent(raw: RawContent): Content {
  const religions = list(
    obj(raw.religions, 'religions.json').religions,
    'religions.json religions',
    (r, where) => ({ ...named(r, where), note: text(r.note, where, 'note') }),
  );
  const jobs = list(obj(raw.jobs, 'jobs.json').jobs, 'jobs.json jobs', (r, where) =>
    named(r, where),
  );
  const jobKeys = Object.values(JOB_KEYS);
  if (jobs.length !== jobKeys.length || jobs.some((j, i) => j.key !== jobKeys[i])) {
    throw new Error(`jobs.json: jobs must be exactly ${jobKeys.join(', ')} in that order`);
  }
  const start = parseStart(obj(raw.start, 'start.json'), jobKeys);
  const pops = parsePops(obj(raw.pops, 'pops.json'), jobKeys);

  const c = obj(raw.cultures, 'cultures.json');
  const cultureGroups = list(c.groups, 'cultures.json groups', (r, where) => named(r, where));
  const groupIds = indexByKey(cultureGroups);
  const religionIds = indexByKey(religions);
  const lifestyleIds = indexByKey(start.lifestyles);
  const cultures = list(c.cultures, 'cultures.json cultures', (r, where) => {
    if (typeof r.historical !== 'boolean')
      throw new Error(`${where}: historical must be true/false`);
    return {
      ...named(r, where),
      group: ref(groupIds, r.group, where, 'group'),
      historical: r.historical,
      religion: ref(religionIds, r.religion, where, 'religion'),
      lifestyle: ref(lifestyleIds, r.lifestyle, where, 'lifestyle'),
      anchors: anchors(r.anchors, where),
      note: text(r.note, where, 'note'),
    };
  });
  const groupUsed = new Set(cultures.map((x) => x.group));
  cultureGroups.forEach((g, i) => {
    if (!groupUsed.has(i)) throw new Error(`cultures.json: group ${g.key} has no cultures`);
  });
  const polities = parsePolities(obj(raw.polities, 'polities.json'));
  const namesBy = obj(obj(raw.names, 'names.json').groups, 'names.json groups');
  const names = cultureGroups.map((g) => {
    const where = `names.json groups.${g.key}`;
    const n = obj(namesBy[g.key], where);
    const parts = (field: string): string[] => {
      const v = n[field];
      if (!Array.isArray(v) || v.length === 0)
        throw new Error(`${where}.${field} must be a non-empty array`);
      return v.map((x: unknown) => text(x, where, field));
    };
    return { start: parts('start'), middle: parts('middle'), end: parts('end') };
  });
  const tech = parseTechs(obj(raw.techs, 'techs.json'), groupIds);
  return { cultureGroups, cultures, religions, jobs, start, pops, polities, names, tech };
}

/** Tech ids are bits in a 32-bit mask. */
const MAX_TECHS = 31;

function parseTechs(s: Record<string, unknown>, groupIds: Map<string, number>): TechParams {
  const ids = new Map<string, number>();
  let startMask = 0;
  const techs = list(s.techs, 'techs.json techs', (r, where): Tech => {
    const k = key(r.key, where);
    const start = r.start === true;
    let requires = 0;
    const req: unknown = r.requires ?? [];
    if (!Array.isArray(req)) throw new Error(`${where}: requires must be an array`);
    for (const x of req) {
      // Only earlier techs: keeps the tree acyclic.
      const id = ref(ids, x, where, 'requires (must be listed earlier)');
      requires |= 1 << id;
    }
    const by: unknown = r.inventedBy ?? [];
    if (!Array.isArray(by)) throw new Error(`${where}: inventedBy must be an array`);
    const b = obj(r.bonus ?? {}, `${where} bonus`);
    for (const x of Object.keys(b)) {
      if (!(TECH_BONUS_KEYS as readonly string[]).includes(x))
        throw new Error(`${where}: unknown bonus ${x}`);
    }
    const tech: Tech = {
      key: k,
      name: text(r.name, where, 'name'),
      start,
      requires,
      cost: start ? 0 : num(r.cost, `${where} cost`, 1, 1e12),
      inventedBy: by.map((g) => ref(groupIds, g, where, 'inventedBy')),
      needsTin: r.needsTin === true,
      bonus: TECH_BONUS_KEYS.map((x) => (x in b ? num(b[x], `${where} bonus.${x}`, 0, 1) : 0)),
    };
    if (start && (requires !== 0 || tech.bonus.some((v) => v !== 0)))
      throw new Error(`${where}: start techs have no requirements or bonus`);
    if (ids.size >= MAX_TECHS) throw new Error(`techs.json: more than ${String(MAX_TECHS)} techs`);
    if (start) startMask |= 1 << ids.size;
    ids.set(k, ids.size);
    return tech;
  });
  const research = obj(s.research, 'techs.json research');
  const building = obj(s.buildingTechs, 'techs.json buildingTechs');
  const buildingTech = (field: string): number => {
    const id = ids.get(key(building[field], `techs.json buildingTechs.${field}`));
    if (id === undefined) throw new Error(`techs.json buildingTechs.${field}: unknown tech`);
    return id;
  };
  const sites = s.tinSites;
  if (!Array.isArray(sites)) throw new Error('techs.json tinSites must be an array');
  return {
    techs,
    startMask,
    perPerson: num(research.perPerson, 'techs.json research.perPerson', 0, 1000),
    perSpecialist: num(research.perSpecialist, 'techs.json research.perSpecialist', 0, 1000),
    neighbourFactor: num(research.neighbourFactor, 'techs.json research.neighbourFactor', 0, 1),
    tinHops: integer(s.tinHops, 'techs.json tinHops', 0, 100),
    irrigationTech: buildingTech('irrigation'),
    monumentTech: buildingTech('monuments'),
    tinSites: sites.map((v: unknown, i) => {
      const where = `techs.json tinSites[${String(i)}]`;
      const r = obj(v, where);
      return {
        name: text(r.name, where, 'name'),
        lon: num(r.lon, `${where} lon`, -180, 180),
        lat: num(r.lat, `${where} lat`, -90, 90),
      };
    }),
  };
}

const KINDS: Record<string, PolityKind> = {
  city_state: PolityKind.CityState,
  chiefdom: PolityKind.Chiefdom,
  tribe: PolityKind.Tribe,
};

function parsePolities(s: Record<string, unknown>): PolityParams {
  const seen = new Set<string>();
  const list = s.notable;
  if (!Array.isArray(list)) throw new Error('polities.json notable must be an array');
  const notable = list.map((v: unknown, i): NotablePolity => {
    const where = `polities.json notable[${String(i)}]`;
    const r = obj(v, where);
    const name = text(r.name, where, 'name');
    if (seen.has(name)) throw new Error(`${where}: duplicate name ${name}`);
    seen.add(name);
    const kind = KINDS[String(r.kind)];
    if (kind === undefined) throw new Error(`${where}: unknown kind ${String(r.kind)}`);
    return {
      name,
      kind,
      lon: num(r.lon, `${where} lon`, -180, 180),
      lat: num(r.lat, `${where} lat`, -90, 90),
      note: text(r.note, where, 'note'),
    };
  });
  const g = obj(s.generated, 'polities.json generated');
  return {
    notable,
    chiefdomSize: integer(g.chiefdomSize, 'polities.json generated.chiefdomSize', 1, 100),
    tribeSize: integer(g.tribeSize, 'polities.json generated.tribeSize', 1, 100),
    chiefdomMinDensity: num(
      g.chiefdomMinDensity,
      'polities.json generated.chiefdomMinDensity',
      0,
      1000,
    ),
    tribeMinDensity: num(g.tribeMinDensity, 'polities.json generated.tribeMinDensity', 0, 1000),
  };
}

function parseBuilding(b: Record<string, unknown>): BuildingParams {
  const n = (field: string, max: number) =>
    num(b[field], `pops.json treasury.building.${field}`, 0, max);
  return {
    maxLevel: integer(b.maxLevel, 'pops.json treasury.building.maxLevel', 0, 255),
    irrigateAbove: n('irrigateAbove', 10),
    reserveMonths: n('reserveMonths', 1000),
    irrigationCost: n('irrigationCost', 1000),
    monumentCost: n('monumentCost', 1000),
    irrigationCapacity: n('irrigationCapacity', 10),
    irrigationShield: n('irrigationShield', 1),
    irrigationUpkeep: n('irrigationUpkeep', 10),
    irrigationDecay: n('irrigationDecay', 1),
    monumentUpkeep: n('monumentUpkeep', 10),
    monumentDecay: n('monumentDecay', 1),
    captureLoss: integer(b.captureLoss, 'pops.json treasury.building.captureLoss', 0, 255),
    monumentCalm: n('monumentCalm', 1),
  };
}

function parsePops(s: Record<string, unknown>, jobKeys: readonly string[]): PopParams {
  const food = obj(s.food, 'pops.json food');
  const foodJobs = obj(food.jobs, 'pops.json food.jobs');
  for (const k of Object.keys(foodJobs)) {
    if (!jobKeys.includes(k)) throw new Error(`pops.json food.jobs: unknown job ${k}`);
  }
  const section = (name: string) => obj(s[name], `pops.json ${name}`);
  const rate = (o: Record<string, unknown>, field: string, what: string, max = 1) =>
    num(o[field], `pops.json ${what}.${field}`, 0, max);
  const growth = section('growth');
  const jobChange = section('jobChange');
  const migration = section('migration');
  const assimilation = section('assimilation');
  const conversion = section('conversion');
  const economy = section('economy');
  const surplus = obj(economy.surplusValue, 'pops.json economy.surplusValue');
  const sharesBy = obj(economy.shares, 'pops.json economy.shares');
  for (const k of Object.keys(sharesBy)) {
    if (!jobKeys.includes(k)) throw new Error(`pops.json economy.shares: unknown job ${k}`);
  }
  const harvest = section('harvest');
  const unrest = section('unrest');
  const revolt = section('revolt');
  const war = section('war');
  const chronicle = section('chronicle');
  const slavery = section('slavery');
  const raid = obj(slavery.raid, 'pops.json slavery.raid');
  const treasury = section('treasury');
  const god = section('god');
  const days = (field: string) => integer(god[field], `pops.json god.${field}`, 1, 100_000);
  return {
    foodJobs: jobKeys.map((k) => {
      if (!(k in foodJobs)) return undefined;
      const j = obj(foodJobs[k], `pops.json food.jobs.${k}`);
      const where = `food.jobs.${k}`;
      return {
        feeds: rate(j, 'feeds', where, 10),
        perKm2: rate(j, 'perKm2', where, 1000),
        perRiverKm: rate(j, 'perRiverKm', where, 100_000),
        desert: rate(j, 'desert', where),
        mountain: rate(j, 'mountain', where),
        steppe: rate(j, 'steppe', where, 5),
      };
    }),
    overflowYield: rate(food, 'overflowYield', 'food'),
    birthRate: rate(growth, 'birthRate', 'growth'),
    deathRate: rate(growth, 'deathRate', 'growth'),
    hungerDeathRate: rate(growth, 'hungerDeathRate', 'growth'),
    jobChangeMonthly: rate(jobChange, 'monthlyRate', 'jobChange'),
    migrationMonthly: rate(migration, 'monthlyRate', 'migration'),
    migrationMinGain: rate(migration, 'minGain', 'migration', 10),
    migrationSeaFactor: rate(migration, 'seaFactor', 'migration'),
    migrationDesertFactor: rate(migration, 'desertFactor', 'migration'),
    assimilationYearly: rate(assimilation, 'yearlyRate', 'assimilation'),
    assimilationSameGroupFactor: rate(assimilation, 'sameGroupFactor', 'assimilation', 100),
    conversionYearly: rate(conversion, 'yearlyRate', 'conversion'),
    maxPopsPerProvince: integer(
      section('limits').maxPopsPerProvince,
      'pops.json limits.maxPopsPerProvince',
      8,
      100_000,
    ),
    foodNeedWeight: rate(economy, 'foodNeedWeight', 'economy'),
    goodsPerArtisan: rate(economy, 'goodsPerArtisan', 'economy', 1000),
    foodSurplusValue: rate(surplus, 'food', 'economy.surplusValue'),
    goodsSurplusValue: rate(surplus, 'goods', 'economy.surplusValue'),
    shares: jobKeys.map((k) => num(sharesBy[k], `pops.json economy.shares.${k}`, 0, 100)),
    harvestCellDegrees: rate(harvest, 'cellDegrees', 'harvest', 90),
    harvestSpread: rate(harvest, 'spread', 'harvest'),
    harvestBadChance: rate(harvest, 'badChance', 'harvest'),
    harvestBad: rate(harvest, 'bad', 'harvest', 2),
    harvestGoodChance: rate(harvest, 'goodChance', 'harvest'),
    harvestGood: rate(harvest, 'good', 'harvest', 2),
    harvestRiverDamping: rate(harvest, 'riverDamping', 'harvest'),
    taxRate: rate(section('tax'), 'rate', 'tax'),
    unrestMonthly: rate(unrest, 'monthlyRate', 'unrest'),
    unrestHunger: rate(unrest, 'hunger', 'unrest'),
    unrestCulture: rate(unrest, 'culture', 'unrest'),
    unrestReligion: rate(unrest, 'religion', 'unrest'),
    unrestTax: rate(unrest, 'tax', 'unrest', 10),
    warriorCalm: rate(unrest, 'warriorCalm', 'unrest', 100),
    warriorUpkeep: rate(treasury, 'warriorUpkeep', 'treasury', 10),
    unpaidDesertion: rate(treasury, 'unpaidDesertion', 'treasury'),
    feastAbove: rate(treasury, 'feastAbove', 'treasury'),
    feastCost: rate(treasury, 'feastCost', 'treasury', 10),
    feastCalm: rate(treasury, 'feastCalm', 'treasury'),
    offeringCost: rate(treasury, 'offeringCost', 'treasury', 10),
    offeringConversion: rate(treasury, 'offeringConversion', 'treasury'),
    building: parseBuilding(obj(treasury.building, 'pops.json treasury.building')),
    revoltThreshold: rate(revolt, 'threshold', 'revolt'),
    revoltMonthly: rate(revolt, 'monthlyChance', 'revolt'),
    warriorStrength: rate(revolt, 'warriorStrength', 'revolt', 1000),
    revoltCrushedDeaths: rate(revolt, 'crushedDeaths', 'revolt'),
    revoltCrushedUnrest: rate(revolt, 'crushedUnrest', 'revolt'),
    chronicleMinPeople: rate(chronicle, 'minPeople', 'chronicle', 1e9),
    famineBelow: rate(chronicle, 'famineBelow', 'chronicle'),
    famineEndsAt: rate(chronicle, 'famineEndsAt', 'chronicle'),
    massMigration: rate(chronicle, 'massMigration', 'chronicle'),
    raidMinPeople: rate(chronicle, 'raidMinPeople', 'chronicle', 1e9),
    monumentMinLevel: rate(chronicle, 'monumentMinLevel', 'chronicle', 255),
    slavery: {
      output: rate(slavery, 'output', 'slavery', 10),
      debtMonthly: rate(slavery, 'debtMonthly', 'slavery'),
      tradeMonthly: rate(slavery, 'tradeMonthly', 'slavery'),
      tradeMinGain: rate(slavery, 'tradeMinGain', 'slavery', 10),
      tradeSeaFactor: rate(slavery, 'tradeSeaFactor', 'slavery'),
      price: rate(slavery, 'price', 'slavery', 1000),
      largeTrade: rate(slavery, 'largeTrade', 'slavery'),
      manumissionMonthly: rate(slavery, 'manumissionMonthly', 'slavery'),
      unrest: rate(slavery, 'unrest', 'slavery'),
      raidYearlyChance: rate(raid, 'yearlyChance', 'slavery.raid'),
      raidMinRatio: rate(raid, 'minRatio', 'slavery.raid', 100),
      raidTaken: rate(raid, 'taken', 'slavery.raid'),
    },
    god: {
      famineHarvest: rate(god, 'famineHarvest', 'god'),
      bumperHarvest: rate(god, 'bumperHarvest', 'god', 10),
      harvestDays: days('harvestDays'),
      plagueDays: days('plagueDays'),
      plagueMonthlyDeaths: rate(god, 'plagueMonthlyDeaths', 'god'),
      plagueSpread: rate(god, 'plagueSpread', 'god'),
      immuneDays: days('immuneDays'),
      waveShare: rate(god, 'waveShare', 'god'),
    },
    war: {
      minRatio: rate(war, 'minRatio', 'war', 100),
      yearlyChance: rate(war, 'yearlyChance', 'war'),
      sameCultureBias: rate(war, 'sameCultureBias', 'war'),
      sameGroupBias: rate(war, 'sameGroupBias', 'war'),
      frontShare: rate(war, 'frontShare', 'war'),
      defenderReserve: rate(war, 'defenderReserve', 'war'),
      loserCasualties: rate(war, 'loserCasualties', 'war'),
      winnerCasualties: rate(war, 'winnerCasualties', 'war'),
      sackDeaths: rate(war, 'sackDeaths', 'war'),
      enslaved: rate(war, 'enslaved', 'war'),
      conquestUnrest: rate(war, 'conquestUnrest', 'war'),
      maxCaptures: integer(war.maxCaptures, 'pops.json war.maxCaptures', 1, 1000),
      exhaustion: rate(war, 'exhaustion', 'war'),
      maxYears: rate(war, 'maxYears', 'war', 1000),
    },
  };
}

function parseStart(s: Record<string, unknown>, jobKeys: readonly string[]): StartParams {
  const lifestyles = list(s.lifestyles, 'start.json lifestyles', (r, where) => {
    const shares = obj(r.jobs, `${where} jobs`);
    for (const k of Object.keys(shares)) {
      if (!jobKeys.includes(k)) throw new Error(`${where}: unknown job ${k}`);
    }
    const jobs = jobKeys.map((k) => (k in shares ? num(shares[k], `${where} jobs.${k}`, 0, 1) : 0));
    if (Math.abs(jobs.reduce((a, b) => a + b, 0) - 1) > 1e-9) {
      throw new Error(`${where}: job shares must sum to 1`);
    }
    return {
      key: key(r.key, where),
      name: text(r.name, where, 'name'),
      density: num(r.density, `${where} density`, 0, 1000),
      riverPerKm: num(r.riverPerKm, `${where} riverPerKm`, 0, 100_000),
      jobs,
    };
  });
  const terrain = obj(s.terrain, 'start.json terrain');
  const spread = obj(s.spread, 'start.json spread');
  return {
    lifestyles,
    desertDensity: num(terrain.desertDensity, 'start.json terrain.desertDensity', 0, 1),
    mountainDensity: num(terrain.mountainDensity, 'start.json terrain.mountainDensity', 0, 1),
    desertCost: num(spread.desertCost, 'start.json spread.desertCost', 0, 100),
    mountainCost: num(spread.mountainCost, 'start.json spread.mountainCost', 0, 100),
    seaCost: num(spread.seaCost, 'start.json spread.seaCost', 1, 100),
    minorityKm: num(spread.minorityKm, 'start.json spread.minorityKm', 0, 10_000),
    maxMinorityShare: num(spread.maxMinorityShare, 'start.json spread.maxMinorityShare', 0, 0.5),
  };
}

function indexByKey(records: readonly { key: string }[]): Map<string, number> {
  return new Map(records.map((r, i) => [r.key, i]));
}

function ref(ids: Map<string, number>, v: unknown, where: string, field: string): number {
  const id = typeof v === 'string' ? ids.get(v) : undefined;
  if (id === undefined) throw new Error(`${where}: unknown ${field} ${String(v)}`);
  return id;
}

function anchors(v: unknown, where: string): [number, number][] {
  if (!Array.isArray(v) || v.length === 0)
    throw new Error(`${where}: anchors must be a non-empty array`);
  return v.map((a: unknown, i) => {
    if (!Array.isArray(a) || a.length !== 2)
      throw new Error(`${where}: anchor ${String(i)} must be [lon, lat]`);
    return [
      num(a[0], `${where} anchor ${String(i)} lon`, -180, 180),
      num(a[1], `${where} anchor ${String(i)} lat`, -90, 90),
    ];
  });
}

function integer(v: unknown, what: string, min: number, max: number): number {
  const n = num(v, what, min, max);
  if (!Number.isInteger(n)) throw new Error(`${what} must be an integer`);
  return n;
}

function num(v: unknown, what: string, min: number, max: number): number {
  if (typeof v !== 'number' || !(v >= min && v <= max)) {
    throw new Error(`${what} must be a number in ${String(min)}..${String(max)}`);
  }
  return v;
}

function key(v: unknown, where: string): string {
  const k = text(v, where, 'key');
  if (!KEY.test(k)) throw new Error(`${where}: key ${k} must be snake_case`);
  return k;
}

/** Validates a non-empty array of records with unique keys. */
function list<T extends { key: string }>(
  value: unknown,
  what: string,
  read: (r: Record<string, unknown>, where: string) => T,
): T[] {
  if (!Array.isArray(value) || value.length === 0)
    throw new Error(`${what}: must be a non-empty array`);
  if (value.length > MAX_IDS) throw new Error(`${what}: more than ${String(MAX_IDS)} entries`);
  const out: T[] = [];
  const keys = new Set<string>();
  for (let i = 0; i < value.length; i++) {
    const where = `${what}[${String(i)}]`;
    const record = read(obj(value[i], where), where);
    if (keys.has(record.key)) throw new Error(`${where}: duplicate key ${record.key}`);
    keys.add(record.key);
    out.push(record);
  }
  return out;
}

function named(
  r: Record<string, unknown>,
  where: string,
): { key: string; name: string; color: string } {
  const color = text(r.color, where, 'color');
  if (!COLOR.test(color)) throw new Error(`${where}: color ${color} must be #rrggbb`);
  return { key: key(r.key, where), name: text(r.name, where, 'name'), color };
}

function text(v: unknown, where: string, field: string): string {
  if (typeof v !== 'string' || v.trim() === '')
    throw new Error(`${where}: ${field} must be a non-empty string`);
  return v;
}

function obj(v: unknown, what: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v))
    throw new Error(`${what}: must be an object`);
  return v as Record<string, unknown>;
}
