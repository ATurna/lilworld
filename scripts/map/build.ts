/**
 * Builds public/map/provinces.json from Natural Earth admin-1 (public domain).
 * Run: npm run map:build. Reproducible: pinned source version + checksum.
 * Map scope: DESIGN.md "Setting", DECISIONS.md D7.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import mapshaper from 'mapshaper';
import { buildPickIndex, pick } from '../../src/render/picking.ts';
import { findStraits, parseSeaRoutes, resolveRoutes } from './adjacency.ts';
import { Cell, cellCosts, partition, type Grid } from './partition.ts';
import {
  planMerges,
  polygonsAreaKm2,
  splitCount,
  type Density,
  type MergeRegion,
} from './rebalance.ts';
import { rasterizeLines, valleyMask, type LonLatGrid } from './valley.ts';

const SOURCE_VERSION = 'v5.1.2';
const SOURCE_BASE = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${SOURCE_VERSION}/geojson`;
const SOURCE_SHA256 = '22d0e3ad85eb3e27f17cabf8ba2d50e554fbc27a87796ff891d958185da62fb5';
const CACHE_DIR = '.cache/map';
/** Natural Earth datasets (public domain, D4/D15), pinned by checksum. */
const SOURCES = {
  admin1: {
    file: 'ne_10m_admin_1_states_provinces',
    sha256: SOURCE_SHA256,
  },
  geography: {
    file: 'ne_10m_geography_regions_polys',
    sha256: 'b7b26e50ea917d3696aec87f932def2bf5f890f5770e441d59c162c6f4c92a77',
  },
  rivers: {
    file: 'ne_10m_rivers_lake_centerlines',
    sha256: 'bb854a900ecbd3b408df46d5e16e3e0f974ba55993f9d8b5c26e855273c0905a',
  },
} as const;
/** Rivers at or below this Natural Earth scalerank are barriers (smaller = more important). */
const RIVER_MAX_SCALERANK = 7;
/**
 * Cradle rivers (D7): Nile, Tigris, Euphrates, Indus, Ganges, by their Natural Earth names (incl.
 * the Nile delta branches, Lake Nasser centreline, Syrian Euphrates and the Shatt al-Arab).
 * Their valleys (~50 km) get finer regions, split across the river, never along it.
 */
const CRADLE_RIVERS = new Set([
  'Nile',
  'Rosetta Branch',
  'Damietta Branch',
  'Tigris',
  'Euphrates',
  'Al Furat',
  'Shatt al Arab',
  'Indus',
  'Ganges',
]);
/** Natural Earth geography regions treated as steppe (coarse regions, D7). */
const STEPPES = new Set(['PONTIC STEPPE', 'KAZAKH STEPPE', 'CASPIAN DEPRESSION']);
/** Valley zone grid cell, degrees (~5 km). */
const VALLEY_CELL = 0.05;
/** Natural Earth classes this as a desert; it is not one. */
const NOT_DESERTS = new Set(['PUNJAB']);
/** Seed for the deterministic wobble noise. */
const NOISE_SEED = 3500;
/** Target number of grid cells per split region (sets the grid resolution). */
const GRID_CELLS = 20_000;
const OUT_FILE = 'public/map/provinces.json';
const SEA_ROUTES_FILE = 'src/data/sea-routes.json';
/** Simplification tolerance in metres; shared borders are simplified together (no slivers). */
const SIMPLIFY_METRES = 1500;
/** Coordinates are rounded to 1/SCALE degrees (0.01° ≈ 1 km). */
const SCALE = 100;

/** Countries included in full (Natural Earth adm0_a3 codes). */
const WHOLE_COUNTRIES = new Set([
  // Europe
  'ALB',
  'ALD',
  'AND',
  'AUT',
  'BEL',
  'BGR',
  'BIH',
  'BLR',
  'CHE',
  'CYN',
  'CYP',
  'CZE',
  'DEU',
  'DNK',
  'EST',
  'FRA',
  'GBR',
  'GGY',
  'GIB',
  'GRC',
  'HRV',
  'HUN',
  'IMN',
  'IRL',
  'ITA',
  'JEY',
  'KOS',
  'LIE',
  'LTU',
  'LUX',
  'LVA',
  'MCO',
  'MDA',
  'MKD',
  'MLT',
  'MNE',
  'NLD',
  'POL',
  'ROU',
  'SMR',
  'SRB',
  'SVK',
  'SVN',
  'UKR',
  'VAT',
  // Caucasus, Anatolia, Near East, Arabia, Iran
  'ARE',
  'ARM',
  'AZE',
  'BHR',
  'GEO',
  'IRN',
  'IRQ',
  'ISR',
  'JOR',
  'KWT',
  'LBN',
  'OMN',
  'PSX',
  'QAT',
  'SAU',
  'SYR',
  'TUR',
  'YEM',
  // Central Asian link, South Asia
  'AFG',
  'TKM',
  'UZB',
  'PAK',
  'BGD',
  'NPL',
  // North and East Africa
  'MAR',
  'SAH',
  'DZA',
  'TUN',
  'LBY',
  'EGY',
  'SDN',
  'ERI',
  'DJI',
  'ETH',
  'SOM',
  'SOL',
]);

/** Countries included only in part: listed admin-1 names. */
const PARTIAL_INCLUDE: Record<string, Set<string>> = {
  // Steppe edge: southern European Russia up to ~52°N, plus Kaliningrad.
  RUS: new Set([
    'Adygey',
    "Astrakhan'",
    'Belgorod',
    'Chechnya',
    'Crimea',
    'Dagestan',
    'Ingush',
    'Kabardin-Balkar',
    'Kaliningrad',
    'Kalmyk',
    'Karachay-Cherkess',
    'Krasnodar',
    'Kursk',
    'North Ossetia',
    'Orenburg',
    'Rostov',
    'Saratov',
    'Sevastopol',
    "Stavropol'",
    'Volgograd',
    'Voronezh',
  ]),
  KAZ: new Set(['Aqtöbe', 'Atyrau', 'Mangghystau', 'West Kazakhstan']),
  KEN: new Set(['Coast']),
  TZA: new Set([
    'Dar-Es-Salaam',
    'Kaskazini-Pemba',
    'Kaskazini-Unguja',
    'Kusini-Pemba',
    'Lindi',
    'Mtwara',
    'Pwani',
    'Tanga',
    'Zanzibar South and Central',
    'Zanzibar West',
  ]),
};

/** Countries included except listed admin-1 names. */
const PARTIAL_EXCLUDE: Record<string, Set<string>> = {
  // Most of India incl. the south; not the far northeast or remote island territories.
  IND: new Set([
    'Andaman and Nicobar',
    'Arunachal Pradesh',
    'Assam',
    'Lakshadweep',
    'Manipur',
    'Meghalaya',
    'Mizoram',
    'Nagaland',
    'Sikkim',
    'Tripura',
  ]),
  // Atlantic islands far outside the Copper Age world.
  ESP: new Set(['Las Palmas', 'Santa Cruz de Tenerife']),
  PRT: new Set(['Azores', 'Madeira']),
};

/** Southern Scandinavia: regions whose label point is south of this latitude. */
const SCANDINAVIA = new Set(['NOR', 'SWE']);
const SCANDINAVIA_MAX_LAT = 61.5;

/** Drops far-flung overseas territories of included countries (e.g. French overseas regions). */
const BBOX = { minLon: -25, maxLon: 95, minLat: -12, maxLat: 72 };

interface SourceProps {
  adm0_a3: string;
  adm1_code: string;
  admin: string;
  name: string | null;
  name_en: string | null;
  latitude: number | null;
  longitude: number | null;
}
interface Feature<P> {
  type: 'Feature';
  properties: P;
  geometry: { type: string; coordinates: unknown } | null;
}
interface FeatureCollection<P> {
  type: 'FeatureCollection';
  features: Feature<P>[];
}
type Ring = number[][];
type Polygon = Ring[];

interface ProvinceAsset {
  id: number;
  name: string;
  country: string;
  /** Other modern countries merged into this province (only present when non-empty). */
  otherCountries?: string[];
  /** Area before simplification, km² (rounded). */
  areaKm2: number;
  /** Province ids sharing a land border (D7). */
  neighbours: number[];
  /** Province ids reachable by sea: straits ≤ 50 km and named routes (D7). */
  seaNeighbours: number[];
  /** Polygons → rings (first = outer) → flat [lon, lat, lon, lat, ...], ring not closed. */
  polygons: number[][][];
}
interface MapAsset {
  source: string;
  provinces: ProvinceAsset[];
}

function inScope(p: SourceProps): boolean {
  const lat = p.latitude ?? 0;
  const lon = p.longitude ?? 0;
  if (lon < BBOX.minLon || lon > BBOX.maxLon || lat < BBOX.minLat || lat > BBOX.maxLat) {
    return false;
  }
  const name = p.name ?? '';
  if (WHOLE_COUNTRIES.has(p.adm0_a3)) return true;
  if (SCANDINAVIA.has(p.adm0_a3)) return lat < SCANDINAVIA_MAX_LAT;
  const include = PARTIAL_INCLUDE[p.adm0_a3];
  if (include) return include.has(name);
  const exclude = PARTIAL_EXCLUDE[p.adm0_a3];
  if (exclude) return !exclude.has(name);
  return false;
}

async function loadSource(source: { file: string; sha256: string }): Promise<string> {
  const path = `${CACHE_DIR}/${source.file}.geojson`;
  if (!existsSync(path)) {
    const url = `${SOURCE_BASE}/${source.file}.geojson`;
    console.log(`Downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Download failed: ${String(res.status)}`);
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  const text = readFileSync(path, 'utf8');
  const hash = createHash('sha256').update(text).digest('hex');
  if (hash !== source.sha256) {
    throw new Error(`Checksum mismatch for ${path}: ${hash}. Delete it and retry.`);
  }
  return text;
}

function round(n: number): number {
  return Math.round(n * SCALE) / SCALE;
}

/** Flattens a ring, rounds it, drops the closing point and consecutive duplicates. */
function flattenRing(ring: Ring): number[] {
  const out: number[] = [];
  const last = ring.length - 1; // GeoJSON rings repeat the first point at the end
  for (let i = 0; i < last; i++) {
    const pt = ring[i];
    if (!pt) continue;
    const x = round(pt[0] ?? 0);
    const y = round(pt[1] ?? 0);
    const n = out.length;
    if (n >= 2 && out[n - 2] === x && out[n - 1] === y) continue;
    out.push(x, y);
  }
  return out;
}

function flatRingAreaKm2(flat: number[]): number {
  const ring: number[][] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) ring.push([flat[i] ?? 0, flat[i + 1] ?? 0]);
  return polygonsAreaKm2([[ring]]);
}

function toPolygons(geometry: Feature<unknown>['geometry']): number[][][] {
  if (!geometry) return [];
  const polys: Polygon[] =
    geometry.type === 'Polygon'
      ? [geometry.coordinates as Polygon]
      : geometry.type === 'MultiPolygon'
        ? (geometry.coordinates as Polygon[])
        : [];
  const out: number[][][] = [];
  for (const poly of polys) {
    const rings: number[][] = [];
    for (const ring of poly) {
      const flat = flattenRing(ring);
      if (flat.length >= 6) rings.push(flat);
      else if (rings.length === 0) break; // degenerate outer ring: drop the whole polygon
    }
    if (rings.length > 0) out.push(rings);
  }
  return out;
}

interface RegionProps {
  code: string;
  name: string;
  country: string;
  /** Other modern countries absorbed by merging (e.g. Monaco into Alpes-Maritimes), joined by "|". */
  otherCountries: string;
  density: Density;
}
type Region = Feature<RegionProps>;
type GeoPolygons = number[][][][];

function geoPolygons(geometry: Feature<unknown>['geometry']): GeoPolygons {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates as number[][][]];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates as GeoPolygons;
  return [];
}

function geoBounds(polys: GeoPolygons): [number, number, number, number] {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const poly of polys) {
    for (const pt of poly[0] ?? []) {
      const [x = 0, y = 0] = pt;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  return [minX, minY, maxX, maxY];
}

async function runMapshaper<P>(
  commands: string,
  input: FeatureCollection<P>,
): Promise<Feature<P>[]> {
  const out = await mapshaper.applyCommands(`-i in.json ${commands} -o out.json format=geojson`, {
    'in.json': input,
  });
  const parsed = JSON.parse(out['out.json'] ?? '{"features":[]}') as FeatureCollection<P>;
  return parsed.features.filter((f) => f.geometry !== null);
}

/** Region neighbours from shared boundary arcs (full-resolution topology). */
async function findNeighbours(regions: Region[]): Promise<number[][]> {
  const out = await mapshaper.applyCommands('-i in.json -o out.json format=topojson', {
    'in.json': { type: 'FeatureCollection', features: regions },
  });
  const topo = JSON.parse(out['out.json'] ?? '{}') as {
    objects: Record<string, { geometries: { arcs?: unknown }[] }>;
  };
  const geometries = Object.values(topo.objects)[0]?.geometries ?? [];
  const owners = new Map<number, number[]>();
  const collect = (node: unknown, owner: number): void => {
    if (typeof node === 'number') {
      const arc = node < 0 ? ~node : node;
      const list = owners.get(arc) ?? [];
      if (list[list.length - 1] !== owner) list.push(owner);
      owners.set(arc, list);
    } else if (Array.isArray(node)) {
      for (const child of node) collect(child, owner);
    }
  };
  geometries.forEach((g, i) => {
    collect(g.arcs, i);
  });
  const neighbours = regions.map(() => new Set<number>());
  for (const list of owners.values()) {
    for (const a of list) for (const b of list) if (a !== b) neighbours[a]?.add(b);
  }
  return neighbours.map((set) => [...set].sort((a, b) => a - b));
}

/** Regions whose bounding boxes come within NEARBY_DEGREES (sea hops for tiny islands). */
const NEARBY_DEGREES = 0.75;
function findNearby(regions: Region[]): number[][] {
  const boxes = regions.map((r) => geoBounds(geoPolygons(r.geometry)));
  return regions.map((_, i) => {
    const [ax0, ay0, ax1, ay1] = boxes[i] ?? [0, 0, 0, 0];
    const near: number[] = [];
    boxes.forEach((_box, j) => {
      if (j === i) return;
      const [bx0, by0, bx1, by1] = boxes[j] ?? [0, 0, 0, 0];
      const gap = NEARBY_DEGREES;
      if (bx0 <= ax1 + gap && bx1 >= ax0 - gap && by0 <= ay1 + gap && by1 >= ay0 - gap)
        near.push(j);
    });
    return near;
  });
}

/** Merges small regions into same-country neighbours (dissolving shared borders). */
async function mergeSmall(regions: Region[]): Promise<Region[]> {
  const neighbours = await findNeighbours(regions);
  const areas = regions.map((r) => polygonsAreaKm2(geoPolygons(r.geometry)));
  const nearby = findNearby(regions);
  const input: MergeRegion[] = regions.map((r, i) => ({
    areaKm2: areas[i] ?? 0,
    country: r.properties.country,
    density: r.properties.density,
    code: r.properties.code,
    neighbours: neighbours[i] ?? [],
    nearby: nearby[i] ?? [],
  }));
  const group = planMerges(input);
  // A merged region takes the name and code of its largest member.
  const largest = new Map<number, number>();
  group.forEach((g, i) => {
    const cur = largest.get(g);
    if (cur === undefined || (areas[i] ?? 0) > (areas[cur] ?? 0)) largest.set(g, i);
  });
  const others = new Map<number, Set<string>>();
  group.forEach((g, i) => {
    const lead = regions[largest.get(g) ?? i];
    const country = regions[i]?.properties.country ?? '';
    if (lead && country !== lead.properties.country) {
      const set = others.get(g) ?? new Set<string>();
      set.add(country);
      others.set(g, set);
    }
  });
  const tagged = regions.map((r, i) => {
    const g = group[i] ?? 0;
    const lead = regions[largest.get(g) ?? i] ?? r;
    const otherCountries = [...(others.get(g) ?? [])].sort().join('|');
    return { ...r, properties: { ...lead.properties, otherCountries, group: g } };
  });
  const merged = await runMapshaper<RegionProps & { group: number }>(
    '-dissolve group copy-fields=code,name,country,otherCountries,density',
    { type: 'FeatureCollection', features: tagged },
  );
  merged.sort((a, b) => a.properties.group - b.properties.group);
  return merged.map((f) => ({
    ...f,
    properties: {
      code: f.properties.code,
      name: f.properties.name,
      country: f.properties.country,
      otherCountries: f.properties.otherCountries,
      density: f.properties.density,
    },
  }));
}

interface Barriers {
  mountains: GeoPolygons[];
  deserts: GeoPolygons[];
  steppes: GeoPolygons[];
  /** Cradle river polylines incl. lake centrelines: the valley zone is built around them. */
  valleyLines: number[][][];
  /** River polylines ([lon, lat] points) with whether they are cradle rivers. */
  rivers: { line: number[][]; cradle: boolean }[];
}

function loadBarriers(geographyText: string, riversText: string): Barriers {
  const geo = JSON.parse(geographyText) as FeatureCollection<{ FEATURECLA: string; NAME: string }>;
  const mountains: GeoPolygons[] = [];
  const deserts: GeoPolygons[] = [];
  const steppes: GeoPolygons[] = [];
  for (const f of geo.features) {
    if (STEPPES.has(f.properties.NAME)) steppes.push(geoPolygons(f.geometry));
    if (f.properties.FEATURECLA === 'Range/mtn') mountains.push(geoPolygons(f.geometry));
    if (f.properties.FEATURECLA === 'Desert' && !NOT_DESERTS.has(f.properties.NAME)) {
      deserts.push(geoPolygons(f.geometry));
    }
  }
  const riv = JSON.parse(riversText) as FeatureCollection<{
    featurecla: string;
    name: string | null;
    scalerank: number;
  }>;
  const rivers: Barriers['rivers'] = [];
  const valleyLines: number[][][] = [];
  for (const f of riv.features) {
    const p = f.properties;
    if (!f.geometry || p.scalerank > RIVER_MAX_SCALERANK) continue;
    const cradle = CRADLE_RIVERS.has(p.name ?? '');
    const lines =
      f.geometry.type === 'LineString'
        ? [f.geometry.coordinates as number[][]]
        : f.geometry.type === 'MultiLineString'
          ? (f.geometry.coordinates as number[][][])
          : [];
    if (cradle) valleyLines.push(...lines);
    if (p.featurecla !== 'River') continue;
    for (const line of lines) rivers.push({ line, cradle });
  }
  return { mountains, deserts, steppes, valleyLines, rivers };
}

function pointInPolygons(x: number, y: number, polys: GeoPolygons): boolean {
  let inside = false;
  for (const poly of polys) {
    for (const ring of poly) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi = 0, yi = 0] = ring[i] ?? [];
        const [xj = 0, yj = 0] = ring[j] ?? [];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
  }
  return inside;
}

/** Scanline fill: sets mask[cell] = 1 for cell centres inside `polys` (even-odd rule). */
function rasterize(
  polys: GeoPolygons,
  mask: Uint8Array,
  cols: number,
  rows: number,
  x0: number,
  y0: number,
  cell: number,
): void {
  const xs: number[] = [];
  for (let r = 0; r < rows; r++) {
    const y = y0 + (r + 0.5) * cell;
    xs.length = 0;
    for (const poly of polys) {
      for (const ring of poly) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [xi = 0, yi = 0] = ring[i] ?? [];
          const [xj = 0, yj = 0] = ring[j] ?? [];
          if (yi > y !== yj > y) xs.push(((xj - xi) * (y - yi)) / (yj - yi) + xi);
        }
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil(((xs[k] ?? 0) - x0) / cell - 0.5));
      const c1 = Math.min(cols - 1, Math.floor(((xs[k + 1] ?? 0) - x0) / cell - 0.5));
      for (let c = c0; c <= c1; c++) mask[r * cols + c] = 1;
    }
  }
}

function boundsOverlap(
  a: [number, number, number, number],
  b: [number, number, number, number],
): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

/**
 * Splits a region into k pieces along natural barriers (partition.ts): mountains first, then
 * rivers; cradle rivers are split across; elsewhere borders wobble with deterministic noise.
 */
async function splitRegion(region: Region, k: number, barriers: Barriers): Promise<Region[]> {
  if (k <= 1) return [region];
  const polys = geoPolygons(region.geometry);
  const bounds = geoBounds(polys);
  const cell = Math.min(
    0.08,
    Math.max(0.02, Math.sqrt(((bounds[2] - bounds[0]) * (bounds[3] - bounds[1])) / GRID_CELLS)),
  );
  const x0 = bounds[0] - cell;
  const y0 = bounds[1] - cell;
  const cols = Math.ceil((bounds[2] - x0) / cell) + 1;
  const rows = Math.ceil((bounds[3] - y0) / cell) + 1;
  const n = cols * rows;
  const box: [number, number, number, number] = [x0, y0, x0 + cols * cell, y0 + rows * cell];
  const midLat = (bounds[1] + bounds[3]) / 2;
  const kmX = 111.32 * Math.cos((midLat * Math.PI) / 180);
  const kmY = 110.57;
  const globalKmX = 111.32 * Math.cos((35 * Math.PI) / 180);

  const grid: Grid = {
    cols,
    rows,
    xKm: new Float64Array(n),
    yKm: new Float64Array(n),
    inside: new Uint8Array(n),
    kind: new Uint8Array(n),
    cellAreaKm2: cell * kmX * cell * kmY,
  };
  const noiseX = new Float64Array(n);
  const noiseY = new Float64Array(n);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const lon = x0 + (c + 0.5) * cell;
      const lat = y0 + (r + 0.5) * cell;
      grid.xKm[i] = (lon - x0) * kmX;
      grid.yKm[i] = (lat - y0) * kmY;
      noiseX[i] = lon * globalKmX;
      noiseY[i] = lat * kmY;
    }
  }
  rasterize(polys, grid.inside, cols, rows, x0, y0, cell);
  const mountain = new Uint8Array(n);
  for (const m of barriers.mountains) {
    if (boundsOverlap(geoBounds(m), box)) rasterize(m, mountain, cols, rows, x0, y0, cell);
  }
  for (let i = 0; i < n; i++) if (mountain[i] === 1) grid.kind[i] = Cell.Mountain;
  const lonLat: LonLatGrid = { cols, rows, x0, y0, cell };
  const lines = (cradle: boolean): number[][][] =>
    barriers.rivers.filter((r) => r.cradle === cradle).map((r) => r.line);
  const river = rasterizeLines(lines(false), lonLat);
  const cradle = rasterizeLines(lines(true), lonLat);
  for (let i = 0; i < n; i++) {
    if (cradle[i] === 1) grid.kind[i] = Cell.CradleRiver;
    else if (river[i] === 1) grid.kind[i] = Cell.River;
  }

  const labels = partition(grid, cellCosts(grid, noiseX, noiseY, NOISE_SEED), k);
  const pieces = await labelPolygons(labels, lonLat);

  const out: Region[] = [];
  for (const piece of pieces) {
    const clipped = await mapshaper.applyCommands(
      '-i region.json -clip piece.json -o out.json format=geojson',
      {
        'region.json': { type: 'FeatureCollection', features: [region] },
        'piece.json': { type: 'FeatureCollection', features: [piece] },
      },
    );
    const fc = JSON.parse(
      clipped['out.json'] ?? '{"features":[]}',
    ) as FeatureCollection<RegionProps>;
    for (const f of fc.features) if (f.geometry) out.push(f);
  }
  out.sort(northToSouth);
  return out;
}

/**
 * Label grid → one feature per label: one rectangle per horizontal run, dissolved per label, then
 * simplified (shared borders stay shared) to smooth the grid staircase.
 */
async function labelPolygons(
  labels: ArrayLike<number>,
  g: LonLatGrid,
): Promise<Feature<{ label: number }>[]> {
  const { cols, rows, x0, y0, cell } = g;
  const runs: Feature<{ label: number }>[] = [];
  for (let r = 0; r < rows; r++) {
    let start = 0;
    for (let c = 1; c <= cols; c++) {
      const i = r * cols + c;
      if (c < cols && labels[i] === labels[i - 1]) continue;
      // Same formulas for shared edges, and a vertex at every cell corner along the top and
      // bottom, so runs in adjacent rows share vertices and dissolve cleanly.
      const ay = y0 + r * cell;
      const by = y0 + (r + 1) * cell;
      const ring: number[][] = [];
      for (let x = start; x <= c; x++) ring.push([x0 + x * cell, ay]);
      for (let x = c; x >= start; x--) ring.push([x0 + x * cell, by]);
      ring.push([x0 + start * cell, ay]);
      runs.push({
        type: 'Feature',
        properties: { label: labels[r * cols + start] ?? 0 },
        geometry: { type: 'Polygon', coordinates: [ring] },
      });
      start = c;
    }
  }
  const cellMetres = Math.round(cell * 110.57 * 1000);
  // Two passes: simplifying in the same call as -dissolve leaves the staircase in place.
  const dissolved = await runMapshaper('-dissolve label', {
    type: 'FeatureCollection',
    features: runs,
  });
  return runMapshaper(`-simplify dp interval=${String(Math.round(cellMetres * 1.2))} keep-shapes`, {
    type: 'FeatureCollection',
    features: dissolved,
  });
}

/** Valley zone polygon (D7): land within ~50 km (wobbly) of a cradle river. */
async function valleyZone(barriers: Barriers): Promise<Feature<{ label: number }>[]> {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const line of barriers.valleyLines) {
    for (const [x = 0, y = 0] of line) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  const pad = 1; // degrees; > VALLEY_KM × (1 + VALLEY_WOBBLE)
  const x0 = Math.floor(minX) - pad;
  const y0 = Math.floor(minY) - pad;
  const g: LonLatGrid = {
    cols: Math.ceil((maxX + pad - x0) / VALLEY_CELL),
    rows: Math.ceil((maxY + pad - y0) / VALLEY_CELL),
    x0,
    y0,
    cell: VALLEY_CELL,
  };
  const mask = valleyMask(rasterizeLines(barriers.valleyLines, g), g, NOISE_SEED);
  return (await labelPolygons(mask, g)).filter((f) => f.properties.label === 1);
}

/**
 * Cuts regions along the valley zone edge (D7): the valley part and the rest become separate
 * regions (each connected part on its own), so the valley can be split fine and the hinterland
 * follows its own density rule. Regions not touching the zone are unchanged.
 */
async function cutValleys(
  regions: Region[],
  zone: Feature<unknown>[],
  barriers: Barriers,
): Promise<Region[]> {
  const zoneFc = { type: 'FeatureCollection', features: zone };
  const zoneBox = geoBounds(zone.flatMap((f) => geoPolygons(f.geometry)));
  const out: Region[] = [];
  for (const region of regions) {
    if (!boundsOverlap(geoBounds(geoPolygons(region.geometry)), zoneBox)) {
      out.push(region);
      continue;
    }
    const cut = async (op: 'clip' | 'erase'): Promise<Region[]> => {
      const res = await mapshaper.applyCommands(
        `-i region.json -${op} zone.json -explode -o out.json format=geojson`,
        { 'region.json': { type: 'FeatureCollection', features: [region] }, 'zone.json': zoneFc },
      );
      // An empty result is written as a GeometryCollection (no `features`).
      const fc = JSON.parse(res['out.json'] ?? '{}') as Partial<FeatureCollection<RegionProps>>;
      return (fc.features ?? []).filter((f) => f.geometry !== null);
    };
    const valley = await cut('clip');
    if (valley.length === 0) {
      out.push(region);
      continue;
    }
    const rest = await cut('erase');
    const tag = (parts: Region[], suffix: string, density?: Density): void => {
      parts.forEach((part, i) => {
        out.push({
          ...part,
          properties: {
            ...region.properties,
            code: `${region.properties.code}-${suffix}${String(i + 1)}`,
            density: density ?? classify(part, barriers),
          },
        });
      });
    };
    tag(valley, 'v', 'valley');
    tag(rest, 'r');
  }
  return out;
}

/** Density class from the bounding-box centre: desert, then steppe, else normal (D7). */
function classify(region: Region, barriers: Barriers): Density {
  const [minX, minY, maxX, maxY] = geoBounds(geoPolygons(region.geometry));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  if (barriers.deserts.some((d) => pointInPolygons(cx, cy, d))) return 'desert';
  if (barriers.steppes.some((d) => pointInPolygons(cx, cy, d))) return 'steppe';
  return 'normal';
}

/**
 * Joins each country's valley parts into one region per connected valley, so the split cuts across
 * the river even where admin borders run along it (Upper Egypt, Iraq).
 */
async function joinValleys(regions: Region[]): Promise<Region[]> {
  const valley = regions.filter((r) => r.properties.density === 'valley');
  const joined = await runMapshaper<RegionProps>(
    '-dissolve country copy-fields=name,otherCountries,density -explode',
    { type: 'FeatureCollection', features: valley },
  );
  return [
    ...regions.filter((r) => r.properties.density !== 'valley'),
    ...joined.map((f, i) => ({
      ...f,
      properties: { ...f.properties, code: `valley-${f.properties.country}-${String(i + 1)}` },
    })),
  ];
}

/**
 * Name for a valley piece: the admin region its stretch of river runs through (a river vertex
 * near the middle of that stretch), else the region covering most of it. Upper Egypt's
 * governorates are narrow strips along the Nile, so area alone would name pieces after the
 * desert governorates beside them.
 */
async function valleyName(piece: Region, parts: Region[], barriers: Barriers): Promise<string> {
  const polys = geoPolygons(piece.geometry);
  const box = geoBounds(polys);
  const onRiver: number[][] = [];
  for (const line of barriers.valleyLines) {
    for (const pt of line) {
      const [x = 0, y = 0] = pt;
      if (x < box[0] || x > box[2] || y < box[1] || y > box[3]) continue;
      if (pointInPolygons(x, y, polys)) onRiver.push(pt);
    }
  }
  const [mx, my] = onRiver[Math.floor(onRiver.length / 2)] ?? [];
  if (mx !== undefined && my !== undefined) {
    const owner = parts.find((p) => pointInPolygons(mx, my, geoPolygons(p.geometry)));
    if (owner) return owner.properties.name;
  }
  const res = await mapshaper.applyCommands(
    '-i parts.json -clip piece.json -o out.json format=geojson',
    {
      'parts.json': { type: 'FeatureCollection', features: parts },
      'piece.json': { type: 'FeatureCollection', features: [piece] },
    },
  );
  const fc = JSON.parse(res['out.json'] ?? '{}') as Partial<FeatureCollection<RegionProps>>;
  let best = piece.properties.name;
  let bestArea = 0;
  for (const f of fc.features ?? []) {
    const area = polygonsAreaKm2(geoPolygons(f.geometry));
    if (area > bestArea) {
      bestArea = area;
      best = f.properties.name;
    }
  }
  return best;
}

/** North → south, then west → east (by bounding-box centre, whole-degree rows). */
function northToSouth(a: Region, b: Region): number {
  const centre = (f: Region): [number, number] => {
    const [x0, y0, x1, y1] = geoBounds(geoPolygons(f.geometry));
    return [(x0 + x1) / 2, (y0 + y1) / 2];
  };
  const [ax, ay] = centre(a);
  const [bx, by] = centre(b);
  return Math.round(by - ay) !== 0 ? by - ay : ax - bx;
}

/**
 * Splits large regions (D7). Pieces keep their region's name; valley pieces take the name of the
 * admin region their stretch of river runs through (`valleyParts`). Names shared within a country
 * are then numbered north → south ("Karnataka 1", "Minya 2").
 */
async function splitLarge(
  regions: Region[],
  barriers: Barriers,
  valleyParts: Region[],
): Promise<(Region & { properties: { areaKm2: number } })[]> {
  const out: (Region & { properties: { areaKm2: number } })[] = [];
  for (const region of regions) {
    const polys = geoPolygons(region.geometry);
    const k = splitCount(polygonsAreaKm2(polys), region.properties.density);
    const pieces = await splitRegion(region, k, barriers);
    const box = geoBounds(polys);
    const parts = valleyParts.filter(
      (p) =>
        p.properties.country === region.properties.country &&
        boundsOverlap(geoBounds(geoPolygons(p.geometry)), box),
    );
    for (const [i, piece] of pieces.entries()) {
      out.push({
        ...piece,
        properties: {
          code:
            pieces.length > 1
              ? `${region.properties.code}-${String(i + 1)}`
              : region.properties.code,
          name:
            region.properties.density === 'valley'
              ? await valleyName(piece, parts, barriers)
              : region.properties.name,
          country: region.properties.country,
          otherCountries: region.properties.otherCountries,
          density: region.properties.density,
          areaKm2: Math.round(polygonsAreaKm2(geoPolygons(piece.geometry))),
        },
      });
    }
  }
  const groups = new Map<string, typeof out>();
  for (const r of out) {
    const key = `${r.properties.country}|${r.properties.name}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    [...group].sort(northToSouth).forEach((r, i) => {
      r.properties.name = `${r.properties.name} ${String(i + 1)}`;
    });
  }
  return out;
}

async function main(): Promise<void> {
  const source = JSON.parse(await loadSource(SOURCES.admin1)) as FeatureCollection<SourceProps>;
  const barriers = loadBarriers(
    await loadSource(SOURCES.geography),
    await loadSource(SOURCES.rivers),
  );
  const scoped = source.features.filter((f) => inScope(f.properties));
  // Land outside the map scope: a strait may not cross it (e.g. Tajikistan, Tibet).
  const offMap = buildPickIndex(
    source.features
      .filter((f) => !inScope(f.properties))
      .map((f, id) => ({
        id,
        name: '',
        country: '',
        areaKm2: 0,
        polygons: geoPolygons(f.geometry).map((poly) => poly.map((ring) => ring.flat())),
      })),
  );
  scoped.sort((a, b) => (a.properties.adm1_code < b.properties.adm1_code ? -1 : 1));
  const source1: Region[] = scoped.map((f) => ({
    type: 'Feature',
    geometry: f.geometry,
    properties: {
      code: f.properties.adm1_code,
      name: f.properties.name_en ?? f.properties.name ?? f.properties.adm1_code,
      country: f.properties.admin,
      otherCountries: '',
      density: 'normal',
    },
  }));
  for (const r of source1) r.properties.density = classify(r, barriers);
  const cut = await cutValleys(source1, await valleyZone(barriers), barriers);
  const regions = await joinValleys(cut);

  const merged = await mergeSmall(regions);
  const balanced = await splitLarge(
    merged,
    barriers,
    cut.filter((r) => r.properties.density === 'valley'),
  );
  console.log(
    `Regions: ${String(source1.length)} source → ${String(cut.length)} after valley cut → ${String(regions.length)} after valley join → ${String(merged.length)} after merge → ${String(balanced.length)} after split`,
  );

  // -clean repairs T-junctions from split cuts so shared borders simplify together (no slivers).
  const simplified = await runMapshaper(
    `-clean -simplify weighted interval=${String(SIMPLIFY_METRES)} keep-shapes`,
    { type: 'FeatureCollection', features: balanced },
  );

  const provinces: ProvinceAsset[] = [];
  const provinceOf: number[] = []; // simplified feature index → province id (-1 if dropped)
  for (const f of simplified) {
    // Largest part first (islands and small clip fragments after it).
    const polygons = toPolygons(f.geometry)
      .map((poly) => ({ poly, area: flatRingAreaKm2(poly[0] ?? []) }))
      .sort((a, b) => b.area - a.area)
      .map((x) => x.poly);
    if (polygons.length === 0) {
      // Too small to survive simplification/rounding.
      console.log(`Dropped (too small): ${f.properties.name}, ${f.properties.country}`);
      provinceOf.push(-1);
      continue;
    }
    provinceOf.push(provinces.length);
    provinces.push({
      id: provinces.length,
      name: f.properties.name,
      country: f.properties.country,
      ...(f.properties.otherCountries
        ? { otherCountries: f.properties.otherCountries.split('|') }
        : {}),
      areaKm2: f.properties.areaKm2,
      neighbours: [],
      seaNeighbours: [],
      polygons,
    });
  }

  // Adjacency (D7): land from shared borders in the final geometry; sea from straits and routes.
  const landByFeature = await findNeighbours(simplified);
  const land = provinces.map(() => new Set<number>());
  landByFeature.forEach((list, fi) => {
    const a = provinceOf[fi] ?? -1;
    for (const fj of list) {
      const b = provinceOf[fj] ?? -1;
      if (a >= 0 && b >= 0 && a !== b) land[a]?.add(b);
    }
  });
  const index = buildPickIndex(provinces);
  const pickAt = (lon: number, lat: number): number => pick(index, lon, lat);
  const pickWithOffMap = (lon: number, lat: number): number => {
    const id = pickAt(lon, lat);
    return id === -1 && pick(offMap, lon, lat) >= 0 ? -2 : id;
  };
  const straits = findStraits(
    provinces,
    land.map((s) => [...s]),
    pickWithOffMap,
  );
  for (const [a, b] of straits.land) {
    land[a]?.add(b);
    land[b]?.add(a);
  }
  const label = (id: number): string =>
    `${provinces[id]?.name ?? '?'} (${provinces[id]?.country ?? '?'})`;
  const routes = parseSeaRoutes(JSON.parse(readFileSync(SEA_ROUTES_FILE, 'utf8')));
  const sea = provinces.map(() => new Set<number>());
  const routePairs = resolveRoutes(routes, pickAt);
  console.log('Sea routes:');
  routes.forEach((r, i) => {
    const [a = 0, b = 0] = routePairs[i] ?? [];
    console.log(`  ${r.name}: ${label(a)} – ${label(b)}`);
  });
  for (const [a, b] of [...straits.sea, ...routePairs]) {
    if (land[a]?.has(b)) continue;
    sea[a]?.add(b);
    sea[b]?.add(a);
  }
  provinces.forEach((p, id) => {
    p.neighbours = [...(land[id] ?? [])].sort((x, y) => x - y);
    p.seaNeighbours = [...(sea[id] ?? [])].sort((x, y) => x - y);
  });
  console.log(`Straits (≤ ${String(50)} km, ${String(straits.sea.length)}):`);
  for (const [a, b] of straits.sea) console.log(`  ${label(a)} – ${label(b)}`);
  console.log(`Land links added from near-touching borders: ${String(straits.land.length)}`);
  const asset: MapAsset = {
    source: `Natural Earth 10m admin-1, geography regions, rivers ${SOURCE_VERSION} (public domain)`,
    provinces,
  };
  mkdirSync('public/map', { recursive: true });
  writeFileSync(OUT_FILE, JSON.stringify(asset));
  console.log(`Wrote ${OUT_FILE}: ${String(provinces.length)} provinces`);
}

await main();
