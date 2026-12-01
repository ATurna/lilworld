/**
 * Save/load (DESIGN §11, D18): the full SimState as versioned JSON. Pops are written only up to
 * `length`, so saves don't carry spare capacity. Loading validates everything and rejects saves
 * from another version or another map asset.
 */
import { COMMAND_TYPES, type Command, type LoggedCommand } from './commands';
import type { Content } from './content';
import { hashMap, type MapData } from './map';
import { createRng, setRngState } from './rng';
import {
  createPopStore,
  EVENT_TYPES,
  indexPops,
  NO_OWNER,
  type PolityKind,
  type PolityStore,
  type PopStore,
  type SimEvent,
  type SimState,
  type War,
} from './state';

/**
 * 2: polities (D28). 3: harvest (D29). 4: events (D31). 5: wars (D32). 6: famine, emigrants (D33).
 * 7: polity techs and research (D34). 8: monuments and irrigation levels (D30). 9: slave imports (D35).
 * 10: god harvest and plague (M5), province commands.
 */
export const SAVE_VERSION = 10;

/** JSON can't write -0, so float arrays store it as this marker (saves must round-trip exactly). */
const NEG_ZERO = '-0';
type SavedFloat = number | typeof NEG_ZERO;
type SavedWar = Omit<War, 'attackerWarriors' | 'defenderWarriors'> & {
  attackerWarriors: SavedFloat;
  defenderWarriors: SavedFloat;
};
const saveFloat = (x: number): SavedFloat => (Object.is(x, -0) ? NEG_ZERO : x);

interface SaveData {
  version: number;
  seed: number;
  mapHash: number;
  day: number;
  rng: number[];
  ownerId: number[];
  harvest: SavedFloat[];
  famine: number[];
  emigrants: SavedFloat[];
  slaveImports: SavedFloat[];
  monuments: number[];
  irrigation: number[];
  godHarvest: SavedFloat[];
  godHarvestUntil: number[];
  plagueUntil: number[];
  immuneUntil: number[];
  pops: {
    length: number;
    free: number[];
    alive: number[];
    province: number[];
    culture: number[];
    religion: number[];
    job: number[];
    size: SavedFloat[];
    wealth: SavedFloat[];
    needsMet: SavedFloat[];
    unrest: SavedFloat[];
  };
  polities: {
    name: string[];
    kind: number[];
    culture: number[];
    religion: number[];
    capital: number[];
    treasury: SavedFloat[];
    techs: number[];
    research: SavedFloat[];
  };
  events: SimEvent[];
  wars: SavedWar[];
  commandLog: LoggedCommand[];
}

export function serializeState(state: SimState): string {
  const p = state.pops;
  const ints = (a: Uint8Array | Uint16Array | Int32Array): number[] =>
    Array.from(a.subarray(0, p.length));
  const floats = (a: Float64Array): SavedFloat[] =>
    Array.from(a.subarray(0, p.length), (x) => (Object.is(x, -0) ? NEG_ZERO : x));
  const data: SaveData = {
    version: SAVE_VERSION,
    seed: state.seed,
    mapHash: state.mapHash,
    day: state.day,
    rng: Array.from(state.rng.state),
    ownerId: Array.from(state.provinces.ownerId),
    harvest: Array.from(state.provinces.harvest, saveFloat),
    famine: Array.from(state.provinces.famine),
    emigrants: Array.from(state.provinces.emigrants, saveFloat),
    slaveImports: Array.from(state.provinces.slaveImports, saveFloat),
    monuments: Array.from(state.provinces.monuments),
    irrigation: Array.from(state.provinces.irrigation),
    godHarvest: Array.from(state.provinces.godHarvest, saveFloat),
    godHarvestUntil: Array.from(state.provinces.godHarvestUntil),
    plagueUntil: Array.from(state.provinces.plagueUntil),
    immuneUntil: Array.from(state.provinces.immuneUntil),
    pops: {
      length: p.length,
      free: [...p.free],
      alive: ints(p.alive),
      province: ints(p.province),
      culture: ints(p.culture),
      religion: ints(p.religion),
      job: ints(p.job),
      size: floats(p.size),
      wealth: floats(p.wealth),
      needsMet: floats(p.needsMet),
      unrest: floats(p.unrest),
    },
    polities: {
      name: [...state.polities.name],
      kind: [...state.polities.kind],
      culture: [...state.polities.culture],
      religion: [...state.polities.religion],
      capital: [...state.polities.capital],
      treasury: state.polities.treasury.map(saveFloat),
      techs: [...state.polities.techs],
      research: state.polities.research.map(saveFloat),
    },
    events: state.events.map((e) => ({ ...e })),
    wars: state.wars.map((w) => ({
      ...w,
      attackerWarriors: saveFloat(w.attackerWarriors),
      defenderWarriors: saveFloat(w.defenderWarriors),
    })),
    commandLog: state.commandLog.map((c) => ({ day: c.day, command: { ...c.command } })),
  };
  return JSON.stringify(data);
}

/** Parses and validates a save for `map`. Throws with a readable message on any problem. */
export function deserializeState(json: string, map: MapData, content: Content): SimState {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error('Save is not valid JSON');
  }
  const d = obj(raw, 'save');
  if (d.version !== SAVE_VERSION) {
    throw new Error(
      `Unsupported save version ${String(d.version)} (expected ${String(SAVE_VERSION)})`,
    );
  }
  const mapHash = int(d.mapHash, 'mapHash', 0, 0xffffffff);
  if (mapHash !== hashMap(map)) throw new Error('Save was made with a different map');
  const seed = int(d.seed, 'seed', 0, 0xffffffff);
  const day = int(d.day, 'day', 0, Number.MAX_SAFE_INTEGER);
  const rngWords = intArray(d.rng, 'rng', 0, 0xffffffff, 4);
  const provinceCount = map.provinces.length;
  const ownerId = intArray(d.ownerId, 'ownerId', NO_OWNER, 0x7fffffff, provinceCount);

  const maxCulture = content.cultures.length - 1;
  const maxReligion = content.religions.length - 1;
  const polities = readPolities(
    obj(d.polities, 'polities'),
    provinceCount,
    maxCulture,
    maxReligion,
  );
  for (const o of ownerId) {
    if (o >= polities.name.length) throw new Error(`ownerId: no polity ${String(o)}`);
  }

  const rng = createRng(seed);
  setRngState(rng, rngWords);
  return {
    seed,
    rng,
    day,
    mapHash,
    provinces: {
      ownerId: Int32Array.from(ownerId),
      harvest: Float64Array.from(floatArray(d.harvest, 'harvest', provinceCount)),
      famine: Uint8Array.from(intArray(d.famine, 'famine', 0, 1, provinceCount)),
      emigrants: Float64Array.from(floatArray(d.emigrants, 'emigrants', provinceCount)),
      slaveImports: Float64Array.from(floatArray(d.slaveImports, 'slaveImports', provinceCount)),
      monuments: Uint8Array.from(intArray(d.monuments, 'monuments', 0, 0xff, provinceCount)),
      irrigation: Uint8Array.from(intArray(d.irrigation, 'irrigation', 0, 0xff, provinceCount)),
      godHarvest: Float64Array.from(floatArray(d.godHarvest, 'godHarvest', provinceCount)),
      godHarvestUntil: Int32Array.from(
        intArray(d.godHarvestUntil, 'godHarvestUntil', 0, 0x7fffffff, provinceCount),
      ),
      plagueUntil: Int32Array.from(
        intArray(d.plagueUntil, 'plagueUntil', 0, 0x7fffffff, provinceCount),
      ),
      immuneUntil: Int32Array.from(
        intArray(d.immuneUntil, 'immuneUntil', 0, 0x7fffffff, provinceCount),
      ),
    },
    pops: readPops(obj(d.pops, 'pops'), provinceCount, maxCulture, maxReligion),
    polities,
    events: readEvents(d.events, day, provinceCount, polities.name.length),
    wars: readWars(d.wars, day, polities.name.length),
    commandLog: readCommandLog(d.commandLog, day, provinceCount),
  };
}

function readPops(
  p: Record<string, unknown>,
  provinceCount: number,
  maxCulture: number,
  maxReligion: number,
): PopStore {
  const length = int(p.length, 'pops.length', 0, 0x7fffffff);
  const alive = intArray(p.alive, 'pops.alive', 0, 1, length);
  const free = intArray(p.free, 'pops.free', 0, length - 1);
  const seen = new Set<number>();
  for (const id of free) {
    if (alive[id] !== 0 || seen.has(id)) throw new Error(`pops.free: bad id ${String(id)}`);
    seen.add(id);
  }
  if (free.length !== length - alive.reduce((n, a) => n + a, 0)) {
    throw new Error('pops.free must list every dead pop');
  }
  const store = createPopStore(Math.max(length, 16));
  store.length = length;
  store.free = free;
  store.alive.set(alive);
  store.province.set(intArray(p.province, 'pops.province', 0, provinceCount - 1, length));
  store.culture.set(intArray(p.culture, 'pops.culture', 0, maxCulture, length));
  store.religion.set(intArray(p.religion, 'pops.religion', 0, maxReligion, length));
  store.job.set(intArray(p.job, 'pops.job', 0, 0xff, length));
  store.size.set(floatArray(p.size, 'pops.size', length));
  store.wealth.set(floatArray(p.wealth, 'pops.wealth', length));
  store.needsMet.set(floatArray(p.needsMet, 'pops.needsMet', length));
  store.unrest.set(floatArray(p.unrest, 'pops.unrest', length));
  indexPops(store);
  return store;
}

function readPolities(
  p: Record<string, unknown>,
  provinceCount: number,
  maxCulture: number,
  maxReligion: number,
): PolityStore {
  if (!Array.isArray(p.name)) throw new Error('polities.name must be an array');
  const n = p.name.length;
  const name = p.name.map((x: unknown, i) => {
    if (typeof x !== 'string' || x === '')
      throw new Error(`polities.name[${String(i)}] must be a non-empty string`);
    return x;
  });
  return {
    name,
    kind: intArray(p.kind, 'polities.kind', 0, 2, n) as PolityKind[],
    culture: intArray(p.culture, 'polities.culture', 0, maxCulture, n),
    religion: intArray(p.religion, 'polities.religion', 0, maxReligion, n),
    capital: intArray(p.capital, 'polities.capital', 0, provinceCount - 1, n),
    treasury: floatArray(p.treasury, 'polities.treasury', n),
    techs: intArray(p.techs, 'polities.techs', 0, 0x7fffffff, n),
    research: floatArray(p.research, 'polities.research', n),
  };
}

function readEvents(
  v: unknown,
  day: number,
  provinceCount: number,
  polityCount: number,
): SimEvent[] {
  if (!Array.isArray(v)) throw new Error('events must be an array');
  let lastDay = 0;
  return v.map((x: unknown, i) => {
    const where = `events[${String(i)}]`;
    const e = obj(x, where);
    if (!EVENT_TYPES.includes(e.type as SimEvent['type'])) {
      throw new Error(`${where}: unknown type ${String(e.type)}`);
    }
    lastDay = int(e.day, `${where}.day`, lastDay, day);
    return {
      day: lastDay,
      type: e.type as SimEvent['type'],
      province: int(e.province, `${where}.province`, NO_OWNER, provinceCount - 1),
      polity: int(e.polity, `${where}.polity`, NO_OWNER, polityCount - 1),
      // An invention's `other` is a tech id (a bit of the 31-bit tech mask); a monument's, a level.
      other: int(
        e.other,
        `${where}.other`,
        NO_OWNER,
        e.type === 'invention' ? 30 : e.type === 'monument' ? 0xff : polityCount - 1,
      ),
    };
  });
}

function readWars(v: unknown, day: number, polityCount: number): War[] {
  if (!Array.isArray(v)) throw new Error('wars must be an array');
  return v.map((x: unknown, i) => {
    const where = `wars[${String(i)}]`;
    const w = obj(x, where);
    const [attackerWarriors = 0, defenderWarriors = 0] = floatArray(
      [w.attackerWarriors, w.defenderWarriors],
      `${where} warriors`,
      2,
    );
    return {
      attacker: int(w.attacker, `${where}.attacker`, 0, polityCount - 1),
      defender: int(w.defender, `${where}.defender`, 0, polityCount - 1),
      startDay: int(w.startDay, `${where}.startDay`, 0, day),
      captures: int(w.captures, `${where}.captures`, 0, 0x7fffffff),
      attackerWarriors,
      defenderWarriors,
    };
  });
}

function readCommandLog(v: unknown, day: number, provinceCount: number): LoggedCommand[] {
  if (!Array.isArray(v)) throw new Error('commandLog must be an array');
  const log: LoggedCommand[] = [];
  let lastDay = 0;
  for (let i = 0; i < v.length; i++) {
    const entry = obj(v[i], `commandLog[${String(i)}]`);
    const at = int(entry.day, `commandLog[${String(i)}].day`, lastDay, day);
    const command = obj(entry.command, `commandLog[${String(i)}].command`);
    const type = command.type;
    if (!COMMAND_TYPES.includes(type as Command['type'])) {
      throw new Error(`commandLog[${String(i)}]: unknown command ${String(type)}`);
    }
    const province = int(
      command.province,
      `commandLog[${String(i)}].command.province`,
      0,
      provinceCount - 1,
    );
    log.push({ day: at, command: { type: type as Command['type'], province } });
    lastDay = at;
  }
  return log;
}

function obj(v: unknown, what: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    throw new Error(`${what} must be an object`);
  }
  return v as Record<string, unknown>;
}

function int(v: unknown, what: string, min: number, max: number): number {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
    throw new Error(`${what} must be an integer in ${String(min)}..${String(max)}`);
  }
  return v;
}

function intArray(v: unknown, what: string, min: number, max: number, length?: number): number[] {
  if (!Array.isArray(v)) throw new Error(`${what} must be an array`);
  if (length !== undefined && v.length !== length) {
    throw new Error(`${what} must have ${String(length)} entries, got ${String(v.length)}`);
  }
  return v.map((x: unknown, i) => int(x, `${what}[${String(i)}]`, min, max));
}

function floatArray(v: unknown, what: string, length: number): number[] {
  if (!Array.isArray(v)) throw new Error(`${what} must be an array`);
  if (v.length !== length) {
    throw new Error(`${what} must have ${String(length)} entries, got ${String(v.length)}`);
  }
  return v.map((x: unknown, i) => {
    if (x === NEG_ZERO) return -0;
    if (typeof x !== 'number' || !Number.isFinite(x)) {
      throw new Error(`${what}[${String(i)}] must be a finite number`);
    }
    return x;
  });
}
