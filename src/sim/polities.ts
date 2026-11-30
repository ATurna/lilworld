/**
 * Starting polities (DESIGN §7, D10, D28): hand-placed notable ones first, then generated from the
 * starting pops. Urban cultures found city-states (one province), farming cultures chiefdoms and
 * herding cultures tribes, grown over neighbouring provinces of the same culture; foragers and
 * sparse land stay unowned. Like the starting pops, independent of the seed.
 */
import type { Content, NameParts } from './content';
import type { MapData } from './map';
import { createRng, int, type Rng } from './rng';
import { nearestProvince } from './setup';
import { addPolity, NO_OWNER, PolityKind, type SimState } from './state';

/** Lifestyle key → kind of polity it founds (none for foragers). */
const KIND_BY_LIFESTYLE: Record<string, PolityKind | undefined> = {
  urban: PolityKind.CityState,
  farming: PolityKind.Chiefdom,
  herding: PolityKind.Tribe,
};

/** Largest culture and people per province, from the pops. */
function provinceCultures(
  state: SimState,
  provinceCount: number,
): { culture: Int32Array; people: Float64Array } {
  const culture = new Int32Array(provinceCount).fill(-1);
  const people = new Float64Array(provinceCount);
  const totals = new Map<number, number>();
  for (let p = 0; p < provinceCount; p++) {
    totals.clear();
    for (const id of state.pops.byProvince[p] ?? []) {
      const size = state.pops.size[id] ?? 0;
      const c = state.pops.culture[id] ?? 0;
      people[p] = (people[p] ?? 0) + size;
      totals.set(c, (totals.get(c) ?? 0) + size);
    }
    let best = -1;
    let bestSize = 0;
    for (const id of state.pops.byProvince[p] ?? []) {
      const c = state.pops.culture[id] ?? 0;
      const t = totals.get(c) ?? 0;
      if (t > bestSize || (t === bestSize && c < best)) {
        best = c;
        bestSize = t;
      }
    }
    culture[p] = best;
  }
  return { culture, people };
}

const VOWELS = 'aeiouy';
const MIN_NAME_LENGTH = 4;

/** Joins syllables; where a vowel meets a vowel, the second is dropped (Laga + ash → Lagash). */
function join(a: string, b: string): string {
  const last = a.charAt(a.length - 1).toLowerCase();
  const first = b.charAt(0).toLowerCase();
  return VOWELS.includes(last) && VOWELS.includes(first) ? a + b.slice(1) : a + b;
}

/** A name from a culture group's syllables: start + end, sometimes with a middle syllable. */
export function generateName(rng: Rng, parts: NameParts): string {
  const pick = (list: readonly string[]): string => list[int(rng, list.length)] ?? '';
  let name = pick(parts.start);
  if (int(rng, 10) < 3) name = join(name, pick(parts.middle));
  name = join(name, pick(parts.end));
  return name.charAt(0).toUpperCase() + name.slice(1).toLowerCase();
}

/** Kind of polity a culture founds by its lifestyle (none for foragers). */
export function kindForCulture(content: Content, culture: number): PolityKind | undefined {
  const lifestyle = content.cultures[culture]?.lifestyle ?? -1;
  return KIND_BY_LIFESTYLE[content.start.lifestyles[lifestyle]?.key ?? ''];
}

/**
 * A polity name from the culture's group syllables, not in `taken`. At least 4 letters: shorter
 * ones read as English words (Bad, Woe) or initials. Falls back to "<name> <suffix>".
 */
export function uniqueName(
  rng: Rng,
  content: Content,
  culture: number,
  taken: ReadonlySet<string>,
  suffix: number,
): string {
  const group = content.cultures[culture]?.group ?? 0;
  const parts = content.names[group] ?? { start: ['X'], middle: [''], end: [''] };
  const ok = (x: string): boolean => x.length >= MIN_NAME_LENGTH && !taken.has(x);
  let name = generateName(rng, parts);
  for (let tries = 0; !ok(name) && tries < 50; tries++) name = generateName(rng, parts);
  return taken.has(name) ? `${name} ${String(suffix)}` : name;
}

/**
 * Call after `polity` loses a province. If it lost its capital, its lowest-id remaining province
 * becomes the capital; if it has none left, it is gone and its treasury is cleared (D40).
 */
export function moveCapital(state: SimState, polity: number): void {
  const owners = state.provinces.ownerId;
  if (owners[state.polities.capital[polity] ?? 0] === polity) return;
  const next = owners.indexOf(polity);
  if (next >= 0) state.polities.capital[polity] = next;
  else state.polities.treasury[polity] = 0;
}

/** Creates the starting polities and assigns province owners. Call after `populate`. */
export function foundPolities(state: SimState, map: MapData, content: Content): void {
  const n = map.provinces.length;
  const owner = state.provinces.ownerId;
  const { culture, people } = provinceCultures(state, n);
  const density = (p: number): number => (people[p] ?? 0) / (map.provinces[p]?.areaKm2 ?? 1);
  const params = content.polities;
  const taken = new Set<string>();

  const found = (name: string, kind: PolityKind, capital: number): number => {
    const c = culture[capital] ?? 0;
    const id = addPolity(state.polities, {
      name,
      kind,
      culture: c,
      religion: content.cultures[c]?.religion ?? 0,
      capital,
      techs: content.tech.startMask,
    });
    taken.add(name);
    owner[capital] = id;
    return id;
  };
  const growPolity = (id: number): void => {
    const kind = state.polities.kind[id] ?? PolityKind.CityState;
    const size =
      kind === PolityKind.CityState
        ? 1
        : kind === PolityKind.Chiefdom
          ? params.chiefdomSize
          : params.tribeSize;
    const minDensity =
      kind === PolityKind.Tribe ? params.tribeMinDensity : params.chiefdomMinDensity;
    grow(id, state.polities.capital[id] ?? 0, size, minDensity);
  };

  /** Greedy growth: repeatedly take the densest unowned land neighbour of the same culture. */
  const grow = (id: number, capital: number, size: number, minDensity: number): void => {
    const held = [capital];
    while (held.length < size) {
      let best = -1;
      for (const p of held) {
        for (const q of map.provinces[p]?.neighbours ?? []) {
          if (owner[q] !== NO_OWNER || culture[q] !== culture[capital] || density(q) < minDensity)
            continue;
          if (best < 0 || density(q) > density(best) || (density(q) === density(best) && q < best))
            best = q;
        }
      }
      if (best < 0) return;
      owner[best] = id;
      held.push(best);
    }
  };

  // 1. Hand-placed notable polities (attested sites): all claim their capitals first, so one
  //    growing doesn't swallow another's site; then they grow, in data order.
  const notable: number[] = [];
  for (const np of params.notable) {
    const p = nearestProvince(map, np.lon, np.lat);
    if (owner[p] !== NO_OWNER || culture[p] === -1) continue;
    notable.push(found(np.name, np.kind, p));
  }
  for (const id of notable) growPolity(id);

  // 2. Generated ones: densest provinces first found polities by their culture's lifestyle.
  const order = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => density(b) - density(a) || a - b,
  );
  for (const p of order) {
    const c = culture[p] ?? -1;
    if (owner[p] !== NO_OWNER || c < 0) continue;
    const kind = kindForCulture(content, c);
    if (kind === undefined) continue;
    const minDensity =
      kind === PolityKind.Tribe ? params.tribeMinDensity : params.chiefdomMinDensity;
    if (kind !== PolityKind.CityState && density(p) < minDensity) continue;
    // Names come from the capital's id, so they don't depend on the seed or on other names.
    const name = uniqueName(createRng(0x9e37 + p), content, c, taken, state.polities.name.length);
    growPolity(found(name, kind, p));
  }
}
