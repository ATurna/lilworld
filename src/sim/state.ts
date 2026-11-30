/**
 * Sim state (D3): only what changes. Static map data lives in MapData (map.ts). Pops are stored as
 * struct-of-arrays indexed by pop id (CLAUDE.md performance rules); freed ids are reused.
 */
import type { LoggedCommand } from './commands';
import { createHasher, hashF64, hashString, hashU32 } from './hash';
import { hashMap, type MapData } from './map';
import { createRng, type Rng } from './rng';

/** Jobs (D9). Stored as a Uint8 code. */
export const Job = {
  Farmer: 0,
  Herder: 1,
  HunterGatherer: 2,
  Artisan: 3,
  Warrior: 4,
  Priest: 5,
  Chief: 6,
  Slave: 7,
} as const;
export type Job = (typeof Job)[keyof typeof Job];

/** No owner (unowned land, D10). */
export const NO_OWNER = -1;

/** Polity kinds (D10). */
export const PolityKind = { CityState: 0, Chiefdom: 1, Tribe: 2 } as const;
export type PolityKind = (typeof PolityKind)[keyof typeof PolityKind];
export const POLITY_KIND_NAMES: Record<PolityKind, string> = {
  [PolityKind.CityState]: 'city-state',
  [PolityKind.Chiefdom]: 'chiefdom',
  [PolityKind.Tribe]: 'tribe',
};

/** Polities by id (DESIGN §7, D28). Few hundred, so plain arrays. */
export interface PolityStore {
  name: string[];
  kind: PolityKind[];
  /** Primary culture and state religion ids. */
  culture: number[];
  religion: number[];
  /** Capital province id. */
  capital: number[];
  treasury: number[];
  /** Known techs, a mask of Content.tech.techs ids (D34). */
  techs: number[];
  /** Research points saved toward the next tech (D34). */
  research: number[];
}

export function createPolityStore(): PolityStore {
  return {
    name: [],
    kind: [],
    culture: [],
    religion: [],
    capital: [],
    treasury: [],
    techs: [],
    research: [],
  };
}

/** Adds a polity and returns its id. */
export function addPolity(
  polities: PolityStore,
  p: {
    name: string;
    kind: PolityKind;
    culture: number;
    religion: number;
    capital: number;
    techs?: number;
  },
): number {
  const id = polities.name.length;
  polities.name.push(p.name);
  polities.kind.push(p.kind);
  polities.culture.push(p.culture);
  polities.religion.push(p.religion);
  polities.capital.push(p.capital);
  polities.treasury.push(0);
  polities.techs.push(p.techs ?? 0);
  polities.research.push(0);
  return id;
}

/** Pops by id: one entry per field; `alive[id] === 0` marks a free slot. DESIGN §3. */
export interface PopStore {
  /** Slots in use or freed: ids are 0..length-1. */
  length: number;
  /** Freed ids, reused last-in first-out. */
  free: number[];
  /**
   * Live pop ids per province, ascending. Derived from `province`/`alive` (rebuilt on load by
   * indexPops; not saved or hashed). Kept sorted so iteration order is the same after a load.
   */
  byProvince: number[][];
  alive: Uint8Array;
  province: Int32Array;
  culture: Uint16Array;
  religion: Uint16Array;
  job: Uint8Array;
  size: Float64Array;
  wealth: Float64Array;
  /** 0–1. */
  needsMet: Float64Array;
  /** 0–1. */
  unrest: Float64Array;
}

/**
 * A notable event, kept for the chronicle (DESIGN §9). `province` is NO_OWNER (-1) when none.
 * - revolt: `polity` lost `province` to new polity `other`, or kept it (`other` = NO_OWNER).
 * - war: `polity` attacked `other`. peace: the war of attacker `polity` on `other` ended.
 * - capture: `polity` took `province` from `other`. destroyed: `polity` lost its last province
 *   (`province`) to `other`.
 * - famine / migration: famine began in, or mass emigration left, `province`; `polity` is its owner
 *   (NO_OWNER if unowned); `other` is NO_OWNER.
 * - invention: `polity` (capital `province`) was the first to learn tech `other` (a tech id, D34).
 * - monument: `polity` raised a monument in `province`, bringing it to level `other` (D30).
 * - raid: `polity` raided `province` (owned by `other`, or NO_OWNER) and carried off slaves (D35).
 * - slave-trade: `province` (owner `polity`) bought many slaves this past year; `other` is NO_OWNER.
 */
export interface SimEvent {
  day: number;
  type:
    | 'revolt'
    | 'war'
    | 'capture'
    | 'peace'
    | 'destroyed'
    | 'famine'
    | 'migration'
    | 'invention'
    | 'monument'
    | 'raid'
    | 'slave-trade';
  province: number;
  polity: number;
  other: number;
}
export const EVENT_TYPES: readonly SimEvent['type'][] = [
  'revolt',
  'war',
  'capture',
  'peace',
  'destroyed',
  'famine',
  'migration',
  'invention',
  'monument',
  'raid',
  'slave-trade',
];

/** An ongoing war (D32): warriors are counted at its start for the exhaustion check. */
export interface War {
  attacker: number;
  defender: number;
  startDay: number;
  captures: number;
  attackerWarriors: number;
  defenderWarriors: number;
}

export interface SimState {
  seed: number;
  rng: Rng;
  /** Days since the start date (day 0 = 1 Jan 3500 BCE, D5). */
  day: number;
  /** hashMap() of the map this state was created for. */
  mapHash: number;
  provinces: {
    /** Owner polity id per province, or NO_OWNER. */
    ownerId: Int32Array;
    /** This year's harvest factor per province (1 = normal; D29). */
    harvest: Float64Array;
    /** 1 while a province is in famine, so a famine is logged once (D33). */
    famine: Uint8Array;
    /** Net people who left by migration this year (negative = arrived), for mass-migration events. */
    emigrants: Float64Array;
    /** Net slaves bought this year (negative = sold), for slave-trade events (D35). */
    slaveImports: Float64Array;
    /** Levels of monuments and irrigation works built by owners (D30); they outlast the owner. */
    monuments: Uint8Array;
    irrigation: Uint8Array;
    /** God famine / bumper harvest (M5): harvest multiplier while day < godHarvestUntil. */
    godHarvest: Float64Array;
    godHarvestUntil: Int32Array;
    /** Plague (M5): raging while day < plagueUntil; can't catch it again while day < immuneUntil. */
    plagueUntil: Int32Array;
    immuneUntil: Int32Array;
  };
  pops: PopStore;
  polities: PolityStore;
  /** Notable events so far, in order. */
  events: SimEvent[];
  /** Ongoing wars, in the order they began. */
  wars: War[];
  /** Commands applied so far, in order (D3); saved so a run can be replayed. */
  commandLog: LoggedCommand[];
}

export interface NewPop {
  province: number;
  culture: number;
  religion: number;
  job: Job;
  size: number;
  wealth: number;
  needsMet: number;
  unrest: number;
}

export function createPopStore(capacity = 256): PopStore {
  return {
    length: 0,
    free: [],
    byProvince: [],
    alive: new Uint8Array(capacity),
    province: new Int32Array(capacity),
    culture: new Uint16Array(capacity),
    religion: new Uint16Array(capacity),
    job: new Uint8Array(capacity),
    size: new Float64Array(capacity),
    wealth: new Float64Array(capacity),
    needsMet: new Float64Array(capacity),
    unrest: new Float64Array(capacity),
  };
}

export function createState(map: MapData, seed: number): SimState {
  return {
    seed,
    rng: createRng(seed),
    day: 0,
    mapHash: hashMap(map),
    provinces: {
      ownerId: new Int32Array(map.provinces.length).fill(NO_OWNER),
      harvest: new Float64Array(map.provinces.length).fill(1),
      famine: new Uint8Array(map.provinces.length),
      emigrants: new Float64Array(map.provinces.length),
      slaveImports: new Float64Array(map.provinces.length),
      monuments: new Uint8Array(map.provinces.length),
      irrigation: new Uint8Array(map.provinces.length),
      godHarvest: new Float64Array(map.provinces.length).fill(1),
      godHarvestUntil: new Int32Array(map.provinces.length),
      plagueUntil: new Int32Array(map.provinces.length),
      immuneUntil: new Int32Array(map.provinces.length),
    },
    pops: createPopStore(),
    polities: createPolityStore(),
    events: [],
    wars: [],
    commandLog: [],
  };
}

/** Adds a pop and returns its id (a freed id if any, else a new one; arrays grow ×2 when full). */
export function addPop(pops: PopStore, pop: NewPop): number {
  let id = pops.free.pop();
  if (id === undefined) {
    if (pops.length === pops.alive.length) grow(pops, Math.max(16, pops.length * 2));
    id = pops.length++;
  }
  pops.alive[id] = 1;
  pops.province[id] = pop.province;
  pops.culture[id] = pop.culture;
  pops.religion[id] = pop.religion;
  pops.job[id] = pop.job;
  pops.size[id] = pop.size;
  pops.wealth[id] = pop.wealth;
  pops.needsMet[id] = pop.needsMet;
  pops.unrest[id] = pop.unrest;
  insertSorted(provinceList(pops, pop.province), id);
  return id;
}

/** Rebuilds `byProvince` from the pop arrays (after loading a save). */
export function indexPops(pops: PopStore): void {
  pops.byProvince = [];
  for (let id = 0; id < pops.length; id++) {
    if (pops.alive[id] === 1) provinceList(pops, pops.province[id] ?? 0).push(id);
  }
}

/** Live pop with exactly this (province, culture, religion, job), or -1. */
export function findPop(
  pops: PopStore,
  province: number,
  culture: number,
  religion: number,
  job: Job,
): number {
  const list = pops.byProvince[province];
  if (!list) return -1;
  for (const id of list) {
    if (pops.culture[id] === culture && pops.religion[id] === religion && pops.job[id] === job) {
      return id;
    }
  }
  return -1;
}

/**
 * Moves `amount` people from pop `from` into the pop with the given key, creating it if needed;
 * wealth and unrest blend by size. If fewer than one person would stay behind, the whole pop moves
 * and is removed. Returns the target id (or `from` if the key is its own, or if creating the target
 * would put more than `maxPerProvince` pops in the province: then nothing moves). May grow the pop
 * arrays, so callers must not hold on to them across calls.
 */
export function movePeople(
  pops: PopStore,
  from: number,
  amount: number,
  province: number,
  culture: number,
  religion: number,
  job: Job,
  maxPerProvince = Infinity,
): number {
  const size = pops.size[from] ?? 0;
  if (pops.alive[from] !== 1 || !(amount > 0)) return from;
  const target = findPop(pops, province, culture, religion, job);
  if (target === from) return from;
  if (target < 0 && (pops.byProvince[province]?.length ?? 0) >= maxPerProvince) return from;
  const moved = size - amount < 1 ? size : amount;
  const wealth = pops.wealth[from] ?? 0;
  const unrest = pops.unrest[from] ?? 0;
  let to = target;
  if (to < 0) {
    to = addPop(pops, {
      province,
      culture,
      religion,
      job,
      size: moved,
      wealth,
      needsMet: pops.needsMet[from] ?? 0,
      unrest,
    });
  } else {
    const old = pops.size[to] ?? 0;
    const total = old + moved;
    pops.wealth[to] = ((pops.wealth[to] ?? 0) * old + wealth * moved) / total;
    pops.unrest[to] = ((pops.unrest[to] ?? 0) * old + unrest * moved) / total;
    pops.size[to] = total;
  }
  if (moved === size) removePop(pops, from);
  else pops.size[from] = size - moved;
  return to;
}

function provinceList(pops: PopStore, province: number): number[] {
  while (pops.byProvince.length <= province) pops.byProvince.push([]);
  return pops.byProvince[province] ?? [];
}

function insertSorted(list: number[], id: number): void {
  let i = list.length;
  while (i > 0 && (list[i - 1] ?? 0) > id) i--;
  list.splice(i, 0, id);
}

/** Frees a pop's id; its fields are zeroed so dead slots never affect hashes or saves. */
export function removePop(pops: PopStore, id: number): void {
  if (id < 0 || id >= pops.length || pops.alive[id] !== 1) {
    throw new Error(`removePop: no live pop ${String(id)}`);
  }
  const list = pops.byProvince[pops.province[id] ?? 0];
  list?.splice(list.indexOf(id), 1);
  pops.alive[id] = 0;
  pops.province[id] = 0;
  pops.culture[id] = 0;
  pops.religion[id] = 0;
  pops.job[id] = 0;
  pops.size[id] = 0;
  pops.wealth[id] = 0;
  pops.needsMet[id] = 0;
  pops.unrest[id] = 0;
  pops.free.push(id);
}

function grow(pops: PopStore, capacity: number): void {
  const copy = <T extends Uint8Array | Uint16Array | Int32Array | Float64Array>(
    old: T,
    make: (n: number) => T,
  ): T => {
    const next = make(capacity);
    next.set(old);
    return next;
  };
  pops.alive = copy(pops.alive, (n) => new Uint8Array(n));
  pops.province = copy(pops.province, (n) => new Int32Array(n));
  pops.culture = copy(pops.culture, (n) => new Uint16Array(n));
  pops.religion = copy(pops.religion, (n) => new Uint16Array(n));
  pops.job = copy(pops.job, (n) => new Uint8Array(n));
  pops.size = copy(pops.size, (n) => new Float64Array(n));
  pops.wealth = copy(pops.wealth, (n) => new Float64Array(n));
  pops.needsMet = copy(pops.needsMet, (n) => new Float64Array(n));
  pops.unrest = copy(pops.unrest, (n) => new Float64Array(n));
}

/**
 * Hash of everything that affects future ticks: seed, RNG state, day, map, owners, pops (slots
 * 0..length-1, so capacity never matters), the free list (it decides the next pop id), polities and
 * events, wars and the command log (so a save→load round trip is checked in full).
 */
export function hashState(state: SimState): number {
  const hs = createHasher();
  hashU32(hs, state.seed);
  for (const w of state.rng.state) hashU32(hs, w);
  hashU32(hs, state.day);
  hashU32(hs, state.mapHash);
  const owners = state.provinces.ownerId;
  hashU32(hs, owners.length);
  for (const o of owners) hashU32(hs, o);
  for (const h of state.provinces.harvest) hashF64(hs, h);
  for (const f of state.provinces.famine) hashU32(hs, f);
  for (const e of state.provinces.emigrants) hashF64(hs, e);
  for (const e of state.provinces.slaveImports) hashF64(hs, e);
  for (const m of state.provinces.monuments) hashU32(hs, m);
  for (const i of state.provinces.irrigation) hashU32(hs, i);
  for (const g of state.provinces.godHarvest) hashF64(hs, g);
  for (const d of state.provinces.godHarvestUntil) hashU32(hs, d);
  for (const d of state.provinces.plagueUntil) hashU32(hs, d);
  for (const d of state.provinces.immuneUntil) hashU32(hs, d);
  const p = state.pops;
  hashU32(hs, p.length);
  for (let i = 0; i < p.length; i++) {
    hashU32(hs, p.alive[i] ?? 0);
    hashU32(hs, p.province[i] ?? 0);
    hashU32(hs, p.culture[i] ?? 0);
    hashU32(hs, p.religion[i] ?? 0);
    hashU32(hs, p.job[i] ?? 0);
    hashF64(hs, p.size[i] ?? 0);
    hashF64(hs, p.wealth[i] ?? 0);
    hashF64(hs, p.needsMet[i] ?? 0);
    hashF64(hs, p.unrest[i] ?? 0);
  }
  hashU32(hs, p.free.length);
  for (const id of p.free) hashU32(hs, id);
  const pol = state.polities;
  hashU32(hs, pol.name.length);
  for (let i = 0; i < pol.name.length; i++) {
    hashString(hs, pol.name[i] ?? '');
    hashU32(hs, pol.kind[i] ?? 0);
    hashU32(hs, pol.culture[i] ?? 0);
    hashU32(hs, pol.religion[i] ?? 0);
    hashU32(hs, pol.capital[i] ?? 0);
    hashF64(hs, pol.treasury[i] ?? 0);
    hashU32(hs, pol.techs[i] ?? 0);
    hashF64(hs, pol.research[i] ?? 0);
  }
  hashU32(hs, state.events.length);
  for (const e of state.events) {
    hashU32(hs, e.day);
    hashString(hs, e.type);
    hashU32(hs, e.province);
    hashU32(hs, e.polity);
    hashU32(hs, e.other);
  }
  hashU32(hs, state.wars.length);
  for (const w of state.wars) {
    hashU32(hs, w.attacker);
    hashU32(hs, w.defender);
    hashU32(hs, w.startDay);
    hashU32(hs, w.captures);
    hashF64(hs, w.attackerWarriors);
    hashF64(hs, w.defenderWarriors);
  }
  hashU32(hs, state.commandLog.length);
  for (const c of state.commandLog) {
    hashU32(hs, c.day);
    hashString(hs, c.command.type);
  }
  return hs.h;
}
