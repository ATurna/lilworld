/**
 * Static content (DESIGN §3–4, D8, D19): culture groups, cultures, religions and jobs from
 * `src/data/*.json`, validated on load (CLAUDE.md rule 4). A record's index is its numeric id, as
 * stored on pops.
 */
import culturesJson from '../data/cultures.json';
import jobsJson from '../data/jobs.json';
import popsJson from '../data/pops.json';
import religionsJson from '../data/religions.json';
import startJson from '../data/start.json';
import { Job } from './state';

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
}

export interface Content {
  readonly cultureGroups: readonly CultureGroup[];
  readonly cultures: readonly Culture[];
  readonly religions: readonly Religion[];
  /** Indexed by Job code. */
  readonly jobs: readonly JobInfo[];
  readonly start: StartParams;
  readonly pops: PopParams;
}

export interface RawContent {
  cultures: unknown;
  religions: unknown;
  jobs: unknown;
  start: unknown;
  pops: unknown;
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
  return { cultureGroups, cultures, religions, jobs, start, pops };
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
