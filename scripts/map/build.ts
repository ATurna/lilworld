/**
 * Builds public/map/provinces.json from Natural Earth admin-1 (public domain).
 * Run: npm run map:build. Reproducible: pinned source version + checksum.
 * Map scope: DESIGN.md "Setting", DECISIONS.md D7.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import mapshaper from 'mapshaper';
import {
  findCut,
  isDesert,
  planMerges,
  polygonsAreaKm2,
  splitCount,
  type MergeRegion,
} from './rebalance.ts';

const SOURCE_VERSION = 'v5.1.2';
const SOURCE_URL = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${SOURCE_VERSION}/geojson/ne_10m_admin_1_states_provinces.geojson`;
const SOURCE_SHA256 = '22d0e3ad85eb3e27f17cabf8ba2d50e554fbc27a87796ff891d958185da62fb5';
const CACHE_FILE = '.cache/map/ne_10m_admin_1_states_provinces.geojson';
const OUT_FILE = 'public/map/provinces.json';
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
  /** Area before simplification, km² (rounded). */
  areaKm2: number;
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

async function loadSource(): Promise<string> {
  if (!existsSync(CACHE_FILE)) {
    console.log(`Downloading ${SOURCE_URL}`);
    const res = await fetch(SOURCE_URL);
    if (!res.ok) throw new Error(`Download failed: ${String(res.status)}`);
    mkdirSync('.cache/map', { recursive: true });
    writeFileSync(CACHE_FILE, Buffer.from(await res.arrayBuffer()));
  }
  const text = readFileSync(CACHE_FILE, 'utf8');
  const hash = createHash('sha256').update(text).digest('hex');
  if (hash !== SOURCE_SHA256) {
    throw new Error(`Checksum mismatch for ${CACHE_FILE}: ${hash}. Delete it and retry.`);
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

/** Same-country regions whose bounding boxes come within NEARBY_DEGREES (islands → mainland). */
const NEARBY_DEGREES = 0.5;
function findNearby(regions: Region[]): number[][] {
  const boxes = regions.map((r) => geoBounds(geoPolygons(r.geometry)));
  return regions.map((r, i) => {
    const [ax0, ay0, ax1, ay1] = boxes[i] ?? [0, 0, 0, 0];
    const near: number[] = [];
    regions.forEach((o, j) => {
      if (j === i || o.properties.country !== r.properties.country) return;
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
  const tagged = regions.map((r, i) => {
    const lead = regions[largest.get(group[i] ?? 0) ?? i] ?? r;
    return { ...r, properties: { ...lead.properties, group: group[i] ?? 0 } };
  });
  const merged = await runMapshaper<RegionProps & { group: number }>(
    '-dissolve group copy-fields=code,name,country',
    { type: 'FeatureCollection', features: tagged },
  );
  merged.sort((a, b) => a.properties.group - b.properties.group);
  return merged.map((f) => ({
    ...f,
    properties: { code: f.properties.code, name: f.properties.name, country: f.properties.country },
  }));
}

/** Recursively bisects a region into k pieces of roughly equal area with straight cuts. */
async function splitRegion(region: Region, k: number): Promise<Region[]> {
  if (k <= 1) return [region];
  const polys = geoPolygons(region.geometry);
  const [minX, minY, maxX, maxY] = geoBounds(polys);
  const midLat = (minY + maxY) / 2;
  const widthKm = (maxX - minX) * Math.cos((midLat * Math.PI) / 180);
  const axis: 0 | 1 = widthKm >= maxY - minY ? 0 : 1;
  const k1 = Math.floor(k / 2);
  const cut = findCut(polys, axis, axis === 0 ? minX : minY, axis === 0 ? maxX : maxY, k1 / k);
  const box = (x0: number, y0: number, x1: number, y1: number): string =>
    `-clip bbox=${[x0, y0, x1, y1].map((n) => n.toFixed(9)).join(',')}`;
  const fc: FeatureCollection<RegionProps> = { type: 'FeatureCollection', features: [region] };
  const [low] =
    axis === 0
      ? await runMapshaper(box(minX - 1, minY - 1, cut, maxY + 1), fc)
      : await runMapshaper(box(minX - 1, minY - 1, maxX + 1, cut), fc);
  const [high] =
    axis === 0
      ? await runMapshaper(box(cut, minY - 1, maxX + 1, maxY + 1), fc)
      : await runMapshaper(box(minX - 1, cut, maxX + 1, maxY + 1), fc);
  const lowParts = low ? await splitRegion(low, k1) : [];
  const highParts = high ? await splitRegion(high, k - k1) : [];
  // Order west→east, or north→south (high latitude first).
  return axis === 0 ? [...lowParts, ...highParts] : [...highParts, ...lowParts];
}

async function splitLarge(
  regions: Region[],
): Promise<(Region & { properties: { areaKm2: number } })[]> {
  const out: (Region & { properties: { areaKm2: number } })[] = [];
  for (const region of regions) {
    const polys = geoPolygons(region.geometry);
    const area = polygonsAreaKm2(polys);
    const [minX, minY, maxX, maxY] = geoBounds(polys);
    const k = splitCount(area, isDesert((minX + maxX) / 2, (minY + maxY) / 2));
    const pieces = await splitRegion(region, k);
    pieces.forEach((piece, i) => {
      out.push({
        ...piece,
        properties: {
          code: k > 1 ? `${region.properties.code}-${String(i + 1)}` : region.properties.code,
          name: k > 1 ? `${region.properties.name} ${String(i + 1)}` : region.properties.name,
          country: region.properties.country,
          areaKm2: Math.round(polygonsAreaKm2(geoPolygons(piece.geometry))),
        },
      });
    });
  }
  return out;
}

async function main(): Promise<void> {
  const source = JSON.parse(await loadSource()) as FeatureCollection<SourceProps>;
  const scoped = source.features.filter((f) => inScope(f.properties));
  scoped.sort((a, b) => (a.properties.adm1_code < b.properties.adm1_code ? -1 : 1));
  const regions: Region[] = scoped.map((f) => ({
    type: 'Feature',
    geometry: f.geometry,
    properties: {
      code: f.properties.adm1_code,
      name: f.properties.name_en ?? f.properties.name ?? f.properties.adm1_code,
      country: f.properties.admin,
    },
  }));

  const merged = await mergeSmall(regions);
  const balanced = await splitLarge(merged);
  console.log(
    `Regions: ${String(regions.length)} source → ${String(merged.length)} after merge → ${String(balanced.length)} after split`,
  );

  // -clean repairs T-junctions from split cuts so shared borders simplify together (no slivers).
  const simplified = await runMapshaper(
    `-clean -simplify weighted interval=${String(SIMPLIFY_METRES)} keep-shapes`,
    { type: 'FeatureCollection', features: balanced },
  );

  const provinces: ProvinceAsset[] = [];
  for (const f of simplified) {
    const polygons = toPolygons(f.geometry);
    if (polygons.length === 0) {
      // Too small to survive simplification/rounding.
      console.log(`Dropped (too small): ${f.properties.name}, ${f.properties.country}`);
      continue;
    }
    provinces.push({
      id: provinces.length,
      name: f.properties.name,
      country: f.properties.country,
      areaKm2: f.properties.areaKm2,
      polygons,
    });
  }
  const asset: MapAsset = {
    source: `Natural Earth 10m admin-1 ${SOURCE_VERSION} (public domain)`,
    provinces,
  };
  mkdirSync('public/map', { recursive: true });
  writeFileSync(OUT_FILE, JSON.stringify(asset));
  console.log(`Wrote ${OUT_FILE}: ${String(provinces.length)} provinces`);
}

await main();
