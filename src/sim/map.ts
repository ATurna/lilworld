/**
 * Static map data for the sim: read-only, loaded once from the map asset (D7, D13). Geometry stays
 * with the renderer; the sim needs only ids, names, areas, terrain and adjacency. Not part of
 * SimState.
 */
import { createHasher, hashF64, hashString, hashU32 } from './hash';

export interface MapProvince {
  readonly id: number;
  readonly name: string;
  readonly country: string;
  readonly areaKm2: number;
  /** Centre, degrees (D21). */
  readonly lon: number;
  readonly lat: number;
  /** Share of the area that is desert, 0–1 (D20). */
  readonly desert: number;
  /** Share of the area that is mountains, 0–1 (D20). */
  readonly mountain: number;
  /** Share of the area that is dry steppe grassland, 0–1 (D20). */
  readonly steppe: number;
  /** Km of major rivers inside the province (D20). */
  readonly riverKm: number;
  /** Province ids sharing a land border. */
  readonly neighbours: readonly number[];
  /** Province ids reachable by sea (straits and named routes). */
  readonly seaNeighbours: readonly number[];
}

export interface MapData {
  readonly provinces: readonly MapProvince[];
}

/** Validates the parsed map asset and keeps the fields the sim uses. Throws on bad data. */
export function parseMap(json: unknown): MapData {
  const list = (json as { provinces?: unknown } | null)?.provinces;
  if (!Array.isArray(list)) throw new Error('Map: missing provinces array');
  const count = list.length;
  const provinces: MapProvince[] = [];
  for (let i = 0; i < count; i++) {
    const p = list[i] as Record<string, unknown>;
    const where = `Map province ${String(i)}`;
    if (p.id !== i) throw new Error(`${where}: id must be ${String(i)}`);
    if (typeof p.name !== 'string' || p.name === '') throw new Error(`${where}: bad name`);
    if (typeof p.country !== 'string') throw new Error(`${where}: bad country`);
    if (typeof p.areaKm2 !== 'number' || !(p.areaKm2 > 0)) throw new Error(`${where}: bad area`);
    const share = (v: unknown, field: string): number => {
      if (typeof v !== 'number' || !(v >= 0 && v <= 1)) throw new Error(`${where}: bad ${field}`);
      return v;
    };
    if (typeof p.lon !== 'number' || !(p.lon >= -180 && p.lon <= 180))
      throw new Error(`${where}: bad lon`);
    if (typeof p.lat !== 'number' || !(p.lat >= -90 && p.lat <= 90))
      throw new Error(`${where}: bad lat`);
    if (typeof p.riverKm !== 'number' || !(p.riverKm >= 0))
      throw new Error(`${where}: bad riverKm`);
    provinces.push({
      id: i,
      name: p.name,
      country: p.country,
      areaKm2: p.areaKm2,
      lon: p.lon,
      lat: p.lat,
      desert: share(p.desert, 'desert'),
      mountain: share(p.mountain, 'mountain'),
      steppe: share(p.steppe, 'steppe'),
      riverKm: p.riverKm,
      neighbours: ids(p.neighbours, count, i, `${where} neighbours`),
      seaNeighbours: ids(p.seaNeighbours, count, i, `${where} seaNeighbours`),
    });
  }
  for (const p of provinces) {
    for (const n of p.neighbours) {
      if (!provinces[n]?.neighbours.includes(p.id)) {
        throw new Error(`Map: land link ${String(p.id)}→${String(n)} is not symmetric`);
      }
    }
    for (const n of p.seaNeighbours) {
      if (!provinces[n]?.seaNeighbours.includes(p.id)) {
        throw new Error(`Map: sea link ${String(p.id)}→${String(n)} is not symmetric`);
      }
    }
  }
  return { provinces };
}

function ids(value: unknown, count: number, self: number, where: string): number[] {
  if (!Array.isArray(value)) throw new Error(`${where}: missing`);
  const out: number[] = [];
  for (const v of value) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v >= count || v === self) {
      throw new Error(`${where}: bad id ${String(v)}`);
    }
    out.push(v);
  }
  return out;
}

/** Hash of the sim-relevant map data; a save records it so a different map asset is rejected. */
export function hashMap(map: MapData): number {
  const hs = createHasher();
  hashU32(hs, map.provinces.length);
  for (const p of map.provinces) {
    hashString(hs, p.name);
    hashString(hs, p.country);
    hashF64(hs, p.areaKm2);
    hashF64(hs, p.lon);
    hashF64(hs, p.lat);
    hashF64(hs, p.desert);
    hashF64(hs, p.mountain);
    hashF64(hs, p.steppe);
    hashF64(hs, p.riverKm);
    hashU32(hs, p.neighbours.length);
    for (const n of p.neighbours) hashU32(hs, n);
    hashU32(hs, p.seaNeighbours.length);
    for (const n of p.seaNeighbours) hashU32(hs, n);
  }
  return hs.h;
}
