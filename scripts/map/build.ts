/**
 * Builds public/map/provinces.json from Natural Earth admin-1 (public domain).
 * Run: npm run map:build. Reproducible: pinned source version + checksum.
 * Map scope: DESIGN.md "Setting", DECISIONS.md D7.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import mapshaper from 'mapshaper';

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

async function main(): Promise<void> {
  const source = JSON.parse(await loadSource()) as FeatureCollection<SourceProps>;
  const scoped = source.features.filter((f) => inScope(f.properties));
  scoped.sort((a, b) => (a.properties.adm1_code < b.properties.adm1_code ? -1 : 1));
  const slim: FeatureCollection<{ code: string; name: string; country: string }> = {
    type: 'FeatureCollection',
    features: scoped.map((f) => ({
      type: 'Feature',
      geometry: f.geometry,
      properties: {
        code: f.properties.adm1_code,
        name: f.properties.name_en ?? f.properties.name ?? f.properties.adm1_code,
        country: f.properties.admin,
      },
    })),
  };

  const out = await mapshaper.applyCommands(
    `-i in.json -simplify weighted interval=${String(SIMPLIFY_METRES)} keep-shapes -o out.json format=geojson`,
    { 'in.json': slim },
  );
  const simplified = JSON.parse(out['out.json'] ?? '') as FeatureCollection<{
    code: string;
    name: string;
    country: string;
  }>;

  const provinces: ProvinceAsset[] = [];
  for (const f of simplified.features) {
    const polygons = toPolygons(f.geometry);
    if (polygons.length === 0) {
      // Too small to survive simplification/rounding (e.g. Vatican City).
      console.log(`Dropped (too small): ${f.properties.name}, ${f.properties.country}`);
      continue;
    }
    provinces.push({
      id: provinces.length,
      name: f.properties.name,
      country: f.properties.country,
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
