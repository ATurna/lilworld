/**
 * Static content (DESIGN §3–4, D8, D19): culture groups, cultures, religions and jobs from
 * `src/data/*.json`, validated on load (CLAUDE.md rule 4). A record's index is its numeric id, as
 * stored on pops.
 */
import culturesJson from '../data/cultures.json';
import jobsJson from '../data/jobs.json';
import religionsJson from '../data/religions.json';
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

export interface Content {
  readonly cultureGroups: readonly CultureGroup[];
  readonly cultures: readonly Culture[];
  readonly religions: readonly Religion[];
  /** Indexed by Job code. */
  readonly jobs: readonly JobInfo[];
}

export interface RawContent {
  cultures: unknown;
  religions: unknown;
  jobs: unknown;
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
  return parseContent({ cultures: culturesJson, religions: religionsJson, jobs: jobsJson });
}

/** Validates raw content; throws with the file and record at fault. */
export function parseContent(raw: RawContent): Content {
  const c = obj(raw.cultures, 'cultures.json');
  const cultureGroups = list(c.groups, 'cultures.json groups', (r, where) => ({
    ...named(r, where),
  }));
  const groupIds = new Map(cultureGroups.map((g, i) => [g.key, i]));
  const cultures = list(c.cultures, 'cultures.json cultures', (r, where) => {
    const group = groupIds.get(r.group as string);
    if (group === undefined) throw new Error(`${where}: unknown group ${String(r.group)}`);
    if (typeof r.historical !== 'boolean')
      throw new Error(`${where}: historical must be true/false`);
    return {
      ...named(r, where),
      group,
      historical: r.historical,
      note: text(r.note, where, 'note'),
    };
  });
  const groupUsed = new Set(cultures.map((x) => x.group));
  cultureGroups.forEach((g, i) => {
    if (!groupUsed.has(i)) throw new Error(`cultures.json: group ${g.key} has no cultures`);
  });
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
  return { cultureGroups, cultures, religions, jobs };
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
  const key = text(r.key, where, 'key');
  if (!KEY.test(key)) throw new Error(`${where}: key ${key} must be snake_case`);
  const color = text(r.color, where, 'color');
  if (!COLOR.test(color)) throw new Error(`${where}: color ${color} must be #rrggbb`);
  return { key, name: text(r.name, where, 'name'), color };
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
