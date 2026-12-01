/**
 * Map modes (DESIGN §1): one colour per province from sim state, read only. Pure (no PixiJS),
 * so it is testable in Node; the caller applies the colours as tints.
 */
import { formatDate } from '../sim/calendar';
import type { Content } from '../sim/content';
import type { MapData } from '../sim/map';
import { NO_OWNER, POLITY_KIND_NAMES, type SimState } from '../sim/state';

export const MAP_MODES = [
  'plain',
  'political',
  'population',
  'culture',
  'religion',
  'unrest',
  'plague',
] as const;
export type MapMode = (typeof MAP_MODES)[number];

export const PLAIN_LAND = 0xc8b98a;
/** Provinces with no people (population, culture and religion modes). */
export const EMPTY = 0x8c8c8c;

/** Density classes, people per km² (log-like steps); colour i covers [BINS[i-1], BINS[i]). */
export const DENSITY_BINS = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5] as const;
/** One hue (orange), light = sparse → dark = dense (sequential; the sea is already blue). */
export const DENSITY_COLORS = [
  0xfde4d3, 0xfbc8a6, 0xf8a877, 0xf4884b, 0xe76624, 0xc4511a, 0x9c3f14, 0x722d0e,
] as const;

/** Unrest classes (people-weighted province average, D31); colour i covers [BINS[i-1], BINS[i]). */
export const UNREST_BINS = [0.05, 0.1, 0.15, 0.25, 0.4] as const;
/** One hue (red), light = calm → dark = restless; the 4th step starts at the revolt threshold. */
export const UNREST_COLORS = [0xfee5d9, 0xfcbba1, 0xfc9272, 0xfb6a4a, 0xde2d26, 0xa50f15] as const;

/** People-weighted average unrest of a province's pops (0 if empty). */
export function provinceUnrest(state: SimState, province: number): number {
  const pops = state.pops;
  let people = 0;
  let unrest = 0;
  for (const id of pops.byProvince[province] ?? []) {
    const size = pops.size[id] ?? 0;
    people += size;
    unrest += size * (pops.unrest[id] ?? 0);
  }
  return people > 0 ? unrest / people : 0;
}

export function unrestColor(unrest: number): number {
  let i = 0;
  while (i < UNREST_BINS.length && unrest >= (UNREST_BINS[i] ?? Infinity)) i++;
  return UNREST_COLORS[i] ?? EMPTY;
}

/** Plague mode (D38, D39): raging outbreak, immune afterwards, untouched. */
export const PLAGUE_COLORS = { raging: 0x8b1a1a, immune: 0x7fa37a } as const;

export function plagueColor(state: SimState, province: number): number {
  if (state.day < (state.provinces.plagueUntil[province] ?? 0)) return PLAGUE_COLORS.raging;
  if (state.day < (state.provinces.immuneUntil[province] ?? 0)) return PLAGUE_COLORS.immune;
  return PLAIN_LAND;
}

export interface ProvinceStats {
  people: number;
  /** Largest culture and religion (ties: lower id), or -1 if empty. */
  culture: number;
  cultureShare: number;
  religion: number;
  religionShare: number;
}

/** Totals for one province from its pops. `scratch` must hold max(cultures, religions) zeros. */
export function provinceStats(
  state: SimState,
  province: number,
  scratch: Float64Array,
): ProvinceStats {
  const pops = state.pops;
  const list = pops.byProvince[province] ?? [];
  let people = 0;
  for (const id of list) people += pops.size[id] ?? 0;
  const [culture, cultureShare] = largest(list, pops.culture, pops.size, scratch, people);
  const [religion, religionShare] = largest(list, pops.religion, pops.size, scratch, people);
  return { people, culture, cultureShare, religion, religionShare };
}

function largest(
  list: readonly number[],
  values: Uint16Array,
  sizes: Float64Array,
  scratch: Float64Array,
  people: number,
): [number, number] {
  for (const id of list) {
    const v = values[id] ?? 0;
    scratch[v] = (scratch[v] ?? 0) + (sizes[id] ?? 0);
  }
  let best = -1;
  for (const id of list) {
    const v = values[id] ?? 0;
    const t = scratch[v] ?? 0;
    if (best < 0 || t > (scratch[best] ?? 0) || (t === (scratch[best] ?? 0) && v < best)) best = v;
  }
  const share = best >= 0 && people > 0 ? (scratch[best] ?? 0) / people : 0;
  for (const id of list) scratch[values[id] ?? 0] = 0;
  return [best, share];
}

export function densityColor(perKm2: number): number {
  let i = 0;
  while (i < DENSITY_BINS.length && perKm2 >= (DENSITY_BINS[i] ?? Infinity)) i++;
  return DENSITY_COLORS[i] ?? EMPTY;
}

const hex = (s: string): number => parseInt(s.slice(1), 16);

/** Fills `out` (one colour per province) for `mode`. */
export function modeColors(
  mode: MapMode,
  state: SimState,
  map: MapData,
  content: Content,
  out: Uint32Array,
): void {
  const scratch = new Float64Array(Math.max(content.cultures.length, content.religions.length));
  for (const p of map.provinces) {
    if (mode === 'plain') {
      out[p.id] = PLAIN_LAND;
      continue;
    }
    if (mode === 'political') {
      out[p.id] = polityColor(state, content, state.provinces.ownerId[p.id] ?? NO_OWNER);
      continue;
    }
    if (mode === 'plague') {
      out[p.id] = plagueColor(state, p.id);
      continue;
    }
    if (mode === 'unrest') {
      const empty = (state.pops.byProvince[p.id]?.length ?? 0) === 0;
      const unowned = (state.provinces.ownerId[p.id] ?? NO_OWNER) === NO_OWNER;
      out[p.id] = empty ? EMPTY : unowned ? PLAIN_LAND : unrestColor(provinceUnrest(state, p.id));
      continue;
    }
    const s = provinceStats(state, p.id, scratch);
    if (s.people < 1) out[p.id] = EMPTY;
    else if (mode === 'population') out[p.id] = densityColor(s.people / p.areaKm2);
    else if (mode === 'culture') out[p.id] = hex(content.cultures[s.culture]?.color ?? '#8c8c8c');
    else out[p.id] = hex(content.religions[s.religion]?.color ?? '#8c8c8c');
  }
}

export interface LegendItem {
  color: number;
  label: string;
  /** Listed under the item above it (a culture under its group). */
  sub?: boolean;
}

/**
 * A polity's colour: its culture's colour, lighter or darker by id so neighbouring polities of one
 * culture differ. Unowned land keeps the plain land colour.
 */
export function polityColor(state: SimState, content: Content, polity: number): number {
  if (polity === NO_OWNER) return PLAIN_LAND;
  const base = hex(content.cultures[state.polities.culture[polity] ?? 0]?.color ?? '#8c8c8c');
  const variant = polity % 3;
  return variant === 0 ? base : variant === 1 ? lighten(base, 0.22) : shade(base, 0.22);
}

/** Legend for a mode: density classes, each culture group with its cultures under it, or religions. */
export function modeLegend(mode: MapMode, content: Content): LegendItem[] {
  if (mode === 'political') return [{ color: PLAIN_LAND, label: 'Unowned land' }];
  if (mode === 'plague') {
    return [
      { color: PLAGUE_COLORS.raging, label: 'Plague' },
      { color: PLAGUE_COLORS.immune, label: 'Immune' },
      { color: PLAIN_LAND, label: 'Untouched' },
    ];
  }
  if (mode === 'unrest') {
    const pct = (x: number | undefined): string => `${String(Math.round((x ?? 0) * 100))}%`;
    return [
      ...UNREST_COLORS.map((color, i) => {
        const lo = UNREST_BINS[i - 1];
        const hi = UNREST_BINS[i];
        const label =
          lo === undefined
            ? `< ${pct(hi)}`
            : hi === undefined
              ? `${pct(lo)}+`
              : `${pct(lo)}–${pct(hi)}`;
        return { color, label: `${label} unrest` };
      }),
      { color: PLAIN_LAND, label: 'Unowned land' },
    ];
  }
  if (mode === 'population') {
    return DENSITY_COLORS.map((color, i) => {
      const lo = DENSITY_BINS[i - 1];
      const hi = DENSITY_BINS[i];
      const label =
        lo === undefined
          ? `< ${String(hi)}`
          : hi === undefined
            ? `${String(lo)}+`
            : `${String(lo)}–${String(hi)}`;
      return { color, label: `${label} /km²` };
    });
  }
  if (mode === 'culture') {
    const out: LegendItem[] = [];
    content.cultureGroups.forEach((g, id) => {
      out.push({ color: hex(g.color), label: g.name });
      for (const c of content.cultures)
        if (c.group === id) out.push({ color: hex(c.color), label: c.name, sub: true });
    });
    return out;
  }
  if (mode === 'religion')
    return content.religions.map((r) => ({ color: hex(r.color), label: r.name }));
  return [];
}

/** One line describing a province in the current mode, for the hover readout. */
export function modeReadout(
  mode: MapMode,
  state: SimState,
  map: MapData,
  content: Content,
  province: number,
): string {
  const p = map.provinces[province];
  if (!p || mode === 'plain') return '';
  if (mode === 'political') return `${p.name}: ${ownerLabel(state, content, province)}`;
  if (mode === 'plague') {
    const plague = state.provinces.plagueUntil[province] ?? 0;
    const immune = state.provinces.immuneUntil[province] ?? 0;
    if (state.day < plague) return `${p.name}: plague until ${formatDate(plague)}`;
    if (state.day < immune) return `${p.name}: immune until ${formatDate(immune)}`;
    return `${p.name}: no plague`;
  }
  if (mode === 'unrest') {
    if ((state.pops.byProvince[province]?.length ?? 0) === 0) return `${p.name}: uninhabited`;
    if ((state.provinces.ownerId[province] ?? NO_OWNER) === NO_OWNER) return `${p.name}: unowned`;
    return `${p.name}: unrest ${String(Math.round(provinceUnrest(state, province) * 100))}%`;
  }
  const scratch = new Float64Array(Math.max(content.cultures.length, content.religions.length));
  const s = provinceStats(state, province, scratch);
  if (s.people < 1) return `${p.name}: uninhabited`;
  const pct = (x: number): string => `${String(Math.round(x * 100))}%`;
  if (mode === 'population') {
    const density = s.people / p.areaKm2;
    return `${p.name}: ${Math.round(s.people).toLocaleString('en')} people, ${density.toFixed(density < 1 ? 2 : 1)}/km²`;
  }
  if (mode === 'culture') {
    return `${p.name}: ${content.cultures[s.culture]?.name ?? '?'} ${pct(s.cultureShare)}`;
  }
  return `${p.name}: ${content.religions[s.religion]?.name ?? '?'} ${pct(s.religionShare)}`;
}

/** "Uruk (city-state, Sumerian)", plus ", at war with Kish" when at war; or "unowned". */
export function ownerLabel(state: SimState, content: Content, province: number): string {
  const o = state.provinces.ownerId[province] ?? NO_OWNER;
  if (o === NO_OWNER) return 'unowned';
  const kind = POLITY_KIND_NAMES[state.polities.kind[o] ?? 0];
  const culture = content.cultures[state.polities.culture[o] ?? 0]?.name ?? '?';
  let enemy = NO_OWNER;
  for (const w of state.wars) {
    if (w.attacker === o) enemy = w.defender;
    else if (w.defender === o) enemy = w.attacker;
  }
  const war = enemy === NO_OWNER ? '' : `, at war with ${state.polities.name[enemy] ?? '?'}`;
  return `${state.polities.name[o] ?? '?'} (${kind}, ${culture})${war}`;
}

/** Mixes a colour toward black by `amount` (0–1). */
export function shade(color: number, amount: number): number {
  const ch = (shift: number): number =>
    Math.round(((color >> shift) & 0xff) * (1 - amount)) << shift;
  return ch(16) | ch(8) | ch(0);
}

/** Mixes a colour toward white by `amount` (0–1), for hover and selection highlights. */
export function lighten(color: number, amount: number): number {
  const ch = (shift: number): number => {
    const c = (color >> shift) & 0xff;
    return Math.round(c + (255 - c) * amount) << shift;
  };
  return ch(16) | ch(8) | ch(0);
}
