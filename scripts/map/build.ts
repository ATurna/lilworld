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
import { planMerges, polygonsAreaKm2, splitCount, type MergeRegion } from './rebalance.ts';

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
/** Cradle rivers: pieces are split across these valleys, never along them (D7). */
const CRADLE_RIVERS = new Set(['Nile', 'Tigris', 'Euphrates', 'Indus', 'Ganges']);
/** Natural Earth classes this as a desert; it is not one. */
const NOT_DESERTS = new Set(['PUNJAB']);
/** Natural Earth plains/lowlands that are dry grassland: good for herding, poor for farming (D20). */
const STEPPES = new Set([
  'PONTIC STEPPE',
  'KAZAKH STEPPE',
  'CASPIAN DEPRESSION',
  'Ustyurt Plateau',
  'KAZAKH UPLAND',
  'SAHEL',
  'Masai Steppe',
  'Iwembere Steppe',
]);
/** Seed for the deterministic wobble noise. */
const NOISE_SEED = 3500;
/** Terrain sampling grid (degrees) for desert/mountain shares (D20). */
const TERRAIN_CELL_DEG = 0.1;
/** Rivers counted in a province's riverKm: the big ones (Nile … Thames, Helmand, Yamuna). */
const TERRAIN_RIVER_MAX_SCALERANK = 6;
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
  /** Centre (area centroid of the largest polygon), degrees; used for distances (D21). */
  lon: number;
  lat: number;
  /** Share of the province inside Natural Earth desert regions, 0–1 (D20). */
  desert: number;
  /** Share of the province inside Natural Earth mountain ranges, 0–1 (D20). */
  mountain: number;
  /** Share of the province inside Natural Earth steppe regions (STEPPES), 0–1 (D20). */
  steppe: number;
  /** Length of major rivers (scalerank ≤ TERRAIN_RIVER_MAX_SCALERANK) inside, km (D20). */
  riverKm: number;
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
    '-dissolve group copy-fields=code,name,country,otherCountries',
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
    },
  }));
}

interface Barriers {
  mountains: GeoPolygons[];
  deserts: GeoPolygons[];
  /** Used for terrain only, not as split barriers. */
  steppes: GeoPolygons[];
  /** River polylines ([lon, lat] points), Natural Earth scalerank, and whether cradle rivers. */
  rivers: { line: number[][]; rank: number; cradle: boolean }[];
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
  for (const f of riv.features) {
    const p = f.properties;
    if (p.featurecla !== 'River' || p.scalerank > RIVER_MAX_SCALERANK || !f.geometry) continue;
    const cradle = CRADLE_RIVERS.has(p.name ?? '');
    const lines =
      f.geometry.type === 'LineString'
        ? [f.geometry.coordinates as number[][]]
        : f.geometry.type === 'MultiLineString'
          ? (f.geometry.coordinates as number[][][])
          : [];
    for (const line of lines) rivers.push({ line, rank: p.scalerank, cradle });
  }
  return { mountains, deserts, steppes, rivers };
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
  for (const river of barriers.rivers) {
    for (let p = 1; p < river.line.length; p++) {
      const [ax = 0, ay = 0] = river.line[p - 1] ?? [];
      const [bx = 0, by = 0] = river.line[p] ?? [];
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (cell / 3)));
      for (let s = 0; s <= steps; s++) {
        const c = Math.floor((ax + ((bx - ax) * s) / steps - x0) / cell);
        const r = Math.floor((ay + ((by - ay) * s) / steps - y0) / cell);
        if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
        grid.kind[r * cols + c] = river.cradle ? Cell.CradleRiver : Cell.River;
      }
    }
  }

  const labels = partition(grid, cellCosts(grid, noiseX, noiseY, NOISE_SEED), k);

  // Label grid → piece polygons: one rectangle per horizontal run, dissolved per label, then
  // simplified (shared borders stay shared) to smooth the grid staircase.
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
  const cellMetres = Math.round(cell * kmY * 1000);
  // Two passes: simplifying in the same call as -dissolve leaves the staircase in place.
  const dissolved = await runMapshaper('-dissolve label', {
    type: 'FeatureCollection',
    features: runs,
  });
  const pieces = await runMapshaper(
    `-simplify dp interval=${String(Math.round(cellMetres * 1.2))} keep-shapes`,
    { type: 'FeatureCollection', features: dissolved },
  );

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
  // Number pieces north → south, then west → east.
  const centre = (f: Region): [number, number] => {
    const [a, b, c, d] = geoBounds(geoPolygons(f.geometry));
    return [(a + c) / 2, (b + d) / 2];
  };
  out.sort((a, b) => {
    const [ax, ay] = centre(a);
    const [bx, by] = centre(b);
    return Math.round(by - ay) !== 0 ? by - ay : ax - bx;
  });
  return out;
}

async function splitLarge(
  regions: Region[],
  barriers: Barriers,
): Promise<(Region & { properties: { areaKm2: number } })[]> {
  const out: (Region & { properties: { areaKm2: number } })[] = [];
  for (const region of regions) {
    const polys = geoPolygons(region.geometry);
    const area = polygonsAreaKm2(polys);
    const [minX, minY, maxX, maxY] = geoBounds(polys);
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const desert = barriers.deserts.some((d) => pointInPolygons(cx, cy, d));
    const k = splitCount(area, desert);
    const pieces = await splitRegion(region, k, barriers);
    pieces.forEach((piece, i) => {
      out.push({
        ...piece,
        properties: {
          code:
            pieces.length > 1
              ? `${region.properties.code}-${String(i + 1)}`
              : region.properties.code,
          name:
            pieces.length > 1
              ? `${region.properties.name} ${String(i + 1)}`
              : region.properties.name,
          country: region.properties.country,
          otherCountries: region.properties.otherCountries,
          areaKm2: Math.round(polygonsAreaKm2(geoPolygons(piece.geometry))),
        },
      });
    });
  }
  return out;
}

/** Area centroid of a flat [lon, lat, ...] ring (planar; fine at province scale), 2 decimals. */
function centroid(flat: number[]): { lon: number; lat: number } {
  let a = 0;
  let cx = 0;
  let cy = 0;
  const n = flat.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = flat[2 * i] ?? 0;
    const yi = flat[2 * i + 1] ?? 0;
    const xj = flat[2 * j] ?? 0;
    const yj = flat[2 * j + 1] ?? 0;
    const cross = xj * yi - xi * yj;
    a += cross;
    cx += (xj + xi) * cross;
    cy += (yj + yi) * cross;
  }
  const r2 = (v: number): number => Math.round(v * 100) / 100;
  return a === 0
    ? { lon: r2(flat[0] ?? 0), lat: r2(flat[1] ?? 0) }
    : { lon: r2(cx / (3 * a)), lat: r2(cy / (3 * a)) };
}

/**
 * Terrain (D20): desert, mountain and steppe shares from a global sample grid (cells weighted by cos(lat)),
 * and km of major rivers from points sampled along each river line.
 */
function measureTerrain(
  provinces: ProvinceAsset[],
  barriers: Barriers,
  pickAt: (lon: number, lat: number) => number,
): void {
  const cell = TERRAIN_CELL_DEG;
  const x0 = BBOX.minLon;
  const y0 = BBOX.minLat;
  const cols = Math.ceil((BBOX.maxLon - x0) / cell);
  const rows = Math.ceil((BBOX.maxLat - y0) / cell);
  const desert = new Uint8Array(cols * rows);
  const mountain = new Uint8Array(cols * rows);
  const steppe = new Uint8Array(cols * rows);
  for (const d of barriers.deserts) rasterize(d, desert, cols, rows, x0, y0, cell);
  for (const m of barriers.mountains) rasterize(m, mountain, cols, rows, x0, y0, cell);
  for (const g of barriers.steppes) rasterize(g, steppe, cols, rows, x0, y0, cell);
  const total = new Float64Array(provinces.length);
  const inDesert = new Float64Array(provinces.length);
  const inMountain = new Float64Array(provinces.length);
  const inSteppe = new Float64Array(provinces.length);
  for (let r = 0; r < rows; r++) {
    const lat = y0 + (r + 0.5) * cell;
    const w = Math.cos((lat * Math.PI) / 180);
    for (let c = 0; c < cols; c++) {
      const id = pickAt(x0 + (c + 0.5) * cell, lat);
      if (id < 0) continue;
      const i = r * cols + c;
      total[id] = (total[id] ?? 0) + w;
      if (desert[i] === 1) inDesert[id] = (inDesert[id] ?? 0) + w;
      if (mountain[i] === 1) inMountain[id] = (inMountain[id] ?? 0) + w;
      if (steppe[i] === 1) inSteppe[id] = (inSteppe[id] ?? 0) + w;
    }
  }
  const riverKm = new Float64Array(provinces.length);
  const stepKm = 2;
  for (const river of barriers.rivers) {
    if (river.rank > TERRAIN_RIVER_MAX_SCALERANK) continue;
    for (let p = 1; p < river.line.length; p++) {
      const [ax = 0, ay = 0] = river.line[p - 1] ?? [];
      const [bx = 0, by = 0] = river.line[p] ?? [];
      const kmX = 111.32 * Math.cos((((ay + by) / 2) * Math.PI) / 180);
      const km = Math.hypot((bx - ax) * kmX, (by - ay) * 110.57);
      const steps = Math.max(1, Math.ceil(km / stepKm));
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        const id = pickAt(ax + (bx - ax) * t, ay + (by - ay) * t);
        if (id >= 0) riverKm[id] = (riverKm[id] ?? 0) + km / steps;
      }
    }
  }
  const share = (part: number, whole: number): number =>
    whole > 0 ? Math.round((part / whole) * 100) / 100 : 0;
  provinces.forEach((p, id) => {
    p.desert = share(inDesert[id] ?? 0, total[id] ?? 0);
    p.mountain = share(inMountain[id] ?? 0, total[id] ?? 0);
    p.steppe = share(inSteppe[id] ?? 0, total[id] ?? 0);
    p.riverKm = Math.round(riverKm[id] ?? 0);
  });
  const count = (f: (p: ProvinceAsset) => boolean): number => provinces.filter(f).length;
  console.log(
    `Terrain: ${String(count((p) => p.desert >= 0.5))} mostly desert, ` +
      `${String(count((p) => p.mountain >= 0.5))} mostly mountain, ` +
      `${String(count((p) => p.steppe >= 0.5))} mostly steppe, ` +
      `${String(count((p) => p.riverKm > 0))} with major rivers, ` +
      `${String(count((p) => total[p.id] === 0))} too small to sample`,
  );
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
  const regions: Region[] = scoped.map((f) => ({
    type: 'Feature',
    geometry: f.geometry,
    properties: {
      code: f.properties.adm1_code,
      name: f.properties.name_en ?? f.properties.name ?? f.properties.adm1_code,
      country: f.properties.admin,
      otherCountries: '',
    },
  }));

  const merged = await mergeSmall(regions);
  const balanced = await splitLarge(merged, barriers);
  console.log(
    `Regions: ${String(regions.length)} source → ${String(merged.length)} after merge → ${String(balanced.length)} after split`,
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
      ...centroid(polygons[0]?.[0] ?? []),
      neighbours: [],
      seaNeighbours: [],
      desert: 0,
      mountain: 0,
      steppe: 0,
      riverKm: 0,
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
  measureTerrain(provinces, barriers, pickAt);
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
