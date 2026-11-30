/**
 * Chronicle data (DESIGN §9, D33): the sim's events as readable entries, newest first. Each war is
 * one entry (its captures and end as details); revolts, famines, mass migrations and inventions
 * (D34), monuments (D30), raids, large slave imports (D35) and god acts (from the command log, D39)
 * are one line each. Pure; reads sim state only.
 */
import { formatDate } from '../sim/calendar';
import type { MapData } from '../sim/map';
import type { Command } from '../sim/commands';
import { NO_OWNER, type SimState } from '../sim/state';

export const CHRONICLE_TYPES = [
  'war',
  'revolt',
  'famine',
  'migration',
  'invention',
  'monument',
  'raid',
  'slave-trade',
  'god',
] as const;
export type ChronicleType = (typeof CHRONICLE_TYPES)[number];
export const CHRONICLE_TYPE_NAMES: Record<ChronicleType, string> = {
  war: 'Wars',
  revolt: 'Revolts',
  famine: 'Famines',
  migration: 'Migrations',
  invention: 'Inventions',
  monument: 'Monuments',
  raid: 'Raids',
  'slave-trade': 'Slave trade',
  god: 'God acts',
};

/** Chronicle text for each god tool (D39), before the province name. */
const GOD_TEXT: Record<Command['type'], string> = {
  famine: 'Famine sent upon ',
  bumper: 'Bumper harvest granted to ',
  plague: 'Plague sent upon ',
  migrationWave: 'Migration wave driven from ',
  inciteRevolt: 'Revolt incited in ',
};

/** Text, a province name (click → select it) or a polity name (click → filter by it). */
export type Segment =
  string | { text: string; province: number } | { text: string; polity: number };

export interface ChronicleLine {
  day: number;
  parts: Segment[];
}

export interface ChronicleEntry extends ChronicleLine {
  type: ChronicleType;
  /** Polities involved, for the nation filter. */
  polities: number[];
  /** Wars: captures and how it ended, oldest first. */
  details: ChronicleLine[];
}

export interface ChronicleFilter {
  types: ReadonlySet<ChronicleType>;
  /** Only entries involving this polity (NO_OWNER = all). */
  polity: number;
}

interface WarEntry {
  entry: ChronicleEntry;
  attacker: number;
  defender: number;
  captures: number;
  destroyed: boolean;
  endDay: number;
}

/** "1 yr 4 mo", "3 mo", "under a month". */
export function formatDuration(days: number): string {
  const years = Math.floor(days / 365);
  const months = Math.floor((days - years * 365) / 30.4);
  const parts: string[] = [];
  if (years > 0) parts.push(`${String(years)} yr`);
  if (months > 0) parts.push(`${String(months)} mo`);
  return parts.length ? parts.join(' ') : 'under a month';
}

const plural = (n: number, word: string): string => `${String(n)} ${word}${n === 1 ? '' : 's'}`;

/** Chronicle entries for `filter`, newest first (wars by the day they began). `techNames` by tech id. */
export function chronicleEntries(
  state: SimState,
  map: MapData,
  filter: ChronicleFilter,
  techNames: readonly string[] = [],
): ChronicleEntry[] {
  const polity = (id: number): Segment =>
    id === NO_OWNER ? 'unowned land' : { text: state.polities.name[id] ?? '?', polity: id };
  const place = (id: number): Segment => ({ text: map.provinces[id]?.name ?? '?', province: id });
  const entries: ChronicleEntry[] = [];
  const wars: WarEntry[] = [];
  /** The latest war between attacker and defender that hasn't ended. */
  const openWar = (attacker: number, defender: number): WarEntry | undefined => {
    for (let i = wars.length - 1; i >= 0; i--) {
      const w = wars[i];
      if (w && w.endDay < 0 && w.attacker === attacker && w.defender === defender) return w;
    }
    return undefined;
  };
  for (const e of state.events) {
    if (e.type === 'war') {
      const entry: ChronicleEntry = {
        day: e.day,
        type: 'war',
        parts: [],
        polities: [e.polity, e.other],
        details: [],
      };
      wars.push({
        entry,
        attacker: e.polity,
        defender: e.other,
        captures: 0,
        destroyed: false,
        endDay: -1,
      });
      entries.push(entry);
    } else if (e.type === 'capture') {
      const w = openWar(e.polity, e.other);
      if (!w) continue;
      w.captures++;
      w.entry.details.push({
        day: e.day,
        parts: [polity(e.polity), ' took ', place(e.province), ' from ', polity(e.other)],
      });
    } else if (e.type === 'destroyed') {
      const w = openWar(e.other, e.polity);
      if (!w) continue;
      w.destroyed = true;
      w.endDay = e.day;
      w.entry.details.push({ day: e.day, parts: [polity(e.polity), ' was destroyed'] });
    } else if (e.type === 'peace') {
      const w = openWar(e.polity, e.other);
      if (!w) continue;
      w.endDay = e.day;
      w.entry.details.push({ day: e.day, parts: ['Peace'] });
    } else if (e.type === 'revolt') {
      const won = e.other !== NO_OWNER;
      entries.push({
        day: e.day,
        type: 'revolt',
        parts: won
          ? [place(e.province), ' rose against ', polity(e.polity), ' and became ', polity(e.other)]
          : [polity(e.polity), ' crushed a revolt in ', place(e.province)],
        polities: won ? [e.polity, e.other] : [e.polity],
        details: [],
      });
    } else if (e.type === 'invention') {
      entries.push({
        day: e.day,
        type: 'invention',
        parts: [polity(e.polity), ` invented ${techNames[e.other] ?? 'something new'}`],
        polities: [e.polity],
        details: [],
      });
    } else if (e.type === 'monument') {
      entries.push({
        day: e.day,
        type: 'monument',
        parts: [
          polity(e.polity),
          e.other > 1 ? ' enlarged the monuments of ' : ' raised a monument at ',
          place(e.province),
        ],
        polities: [e.polity],
        details: [],
      });
    } else if (e.type === 'raid') {
      entries.push({
        day: e.day,
        type: 'raid',
        parts: [
          polity(e.polity),
          ' raided ',
          place(e.province),
          ...(e.other === NO_OWNER ? [] : [' (', polity(e.other), ')']),
          ' for slaves',
        ],
        polities: e.other === NO_OWNER ? [e.polity] : [e.polity, e.other],
        details: [],
      });
    } else if (e.type === 'slave-trade') {
      entries.push({
        day: e.day,
        type: 'slave-trade',
        parts: [
          'Slave market in ',
          place(e.province),
          ...(e.polity === NO_OWNER ? [] : [' (', polity(e.polity), ')']),
        ],
        polities: e.polity === NO_OWNER ? [] : [e.polity],
        details: [],
      });
    } else {
      const head = e.type === 'famine' ? 'Famine in ' : 'Mass emigration from ';
      entries.push({
        day: e.day,
        type: e.type,
        parts: [
          head,
          place(e.province),
          ...(e.polity === NO_OWNER ? [] : [' (', polity(e.polity), ')']),
        ],
        polities: e.polity === NO_OWNER ? [] : [e.polity],
        details: [],
      });
    }
  }
  // God acts come from the command log; they have no polity, so a nation filter hides them.
  for (const c of state.commandLog) {
    entries.push({
      day: c.day,
      type: 'god',
      parts: [GOD_TEXT[c.command.type], place(c.command.province)],
      polities: [],
      details: [],
    });
  }
  for (const w of wars) {
    const a = polity(w.attacker);
    const d = polity(w.defender);
    const taken = plural(w.captures, 'province');
    if (w.endDay < 0) {
      w.entry.parts = [a, ' is at war with ', d, ` (${taken} taken so far)`];
    } else {
      const how = w.destroyed ? ['destroyed ', d] : ['fought ', d];
      const length = formatDuration(w.endDay - w.entry.day);
      w.entry.parts = [a, ' ', ...how, `: ${taken} taken in ${length}`];
    }
  }
  const out: ChronicleEntry[] = [];
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    if (!e || !filter.types.has(e.type)) continue;
    if (filter.polity !== NO_OWNER && !e.polities.includes(filter.polity)) continue;
    out.push(e);
  }
  // Events are in day order, so wars (dated by their start) only need a stable re-sort.
  return out.sort((x, y) => y.day - x.day);
}

/** Plain text of a line, for tests and tooltips. */
export function lineText(line: ChronicleLine): string {
  const text = line.parts.map((p) => (typeof p === 'string' ? p : p.text)).join('');
  return `${formatDate(line.day)}: ${text}`;
}
