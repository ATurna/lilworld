/**
 * Sums a HYDE population-count grid (ESRI ASCII, D44) over the map's provinces by region.
 * Pure: the caller reads the files, so it is testable on small synthetic grids.
 */
/** Province id at [lon, lat], or -1 (sea / off-map). */
export type PickFn = (lon: number, lat: number) => number;

export interface AscGrid {
  cols: number;
  rows: number;
  /** Lon/lat of the lower-left corner of the grid. */
  xll: number;
  yll: number;
  cellDeg: number;
  /** Row-major from the top (north) row, as the file stores it; NODATA cells are 0. */
  values: Float64Array;
}

const HEADER_KEYS = ['ncols', 'nrows', 'xllcorner', 'yllcorner', 'cellsize', 'nodata_value'];

/** Parses an ESRI ASCII grid (six header lines, then values). */
export function parseAsc(text: string): AscGrid {
  const header = new Map<string, number>();
  let pos = 0;
  for (let i = 0; i < HEADER_KEYS.length; i++) {
    const end = text.indexOf('\n', pos);
    const line = text.slice(pos, end < 0 ? text.length : end).trim();
    pos = end < 0 ? text.length : end + 1;
    const [key, value] = line.split(/\s+/);
    if (key === undefined || value === undefined) throw new Error(`asc: bad header line "${line}"`);
    header.set(key.toLowerCase(), Number(value));
  }
  const get = (k: string): number => {
    const v = header.get(k);
    if (v === undefined || !Number.isFinite(v)) throw new Error(`asc: missing ${k}`);
    return v;
  };
  const cols = get('ncols');
  const rows = get('nrows');
  const nodata = get('nodata_value');
  const values = new Float64Array(cols * rows);
  let n = 0;
  const len = text.length;
  while (pos < len) {
    while (pos < len && text.charCodeAt(pos) <= 32) pos++;
    if (pos >= len) break;
    let end = pos;
    while (end < len && text.charCodeAt(end) > 32) end++;
    if (n >= values.length) throw new Error('asc: more values than ncols × nrows');
    const v = Number(text.slice(pos, end));
    if (Number.isNaN(v)) throw new Error(`asc: bad value at index ${String(n)}`);
    values[n++] = v === nodata || v < 0 ? 0 : v;
    pos = end;
  }
  if (n !== values.length)
    throw new Error(`asc: ${String(n)} values, expected ${String(cols * rows)}`);
  return {
    cols,
    rows,
    xll: get('xllcorner'),
    yll: get('yllcorner'),
    cellDeg: get('cellsize'),
    values,
  };
}

export interface RegionTotals {
  /** People per region index. */
  people: Float64Array;
  /** People in cells whose centre lies in a province. */
  inside: number;
  /** People in cells whose centre misses every province but a corner hits one (coastal cells). */
  snapped: number;
}

/** Corner offsets, in half cells, tried in this order when a cell's centre misses. */
const CORNERS = [-1, -1, 1, -1, -1, 1, 1, 1];

/**
 * Assigns each populated cell to the province under its centre, else under its first corner that
 * hits one (so coastal cells cut by the simplified coastline still count), and sums by region.
 */
export function sumByRegion(
  grid: AscGrid,
  pick: PickFn,
  regionOf: Int32Array,
  regionCount: number,
): RegionTotals {
  const people = new Float64Array(regionCount);
  let inside = 0;
  let snapped = 0;
  const half = grid.cellDeg / 2;
  for (let r = 0; r < grid.rows; r++) {
    const lat = grid.yll + (grid.rows - 1 - r + 0.5) * grid.cellDeg;
    for (let c = 0; c < grid.cols; c++) {
      const v = grid.values[r * grid.cols + c] ?? 0;
      if (v <= 0) continue;
      const lon = grid.xll + (c + 0.5) * grid.cellDeg;
      let id = pick(lon, lat);
      if (id >= 0) {
        inside += v;
      } else {
        for (let k = 0; k < CORNERS.length && id < 0; k += 2) {
          id = pick(lon + (CORNERS[k] ?? 0) * half, lat + (CORNERS[k + 1] ?? 0) * half);
        }
        if (id < 0) continue;
        snapped += v;
      }
      const region = regionOf[id] ?? -1;
      if (region >= 0) people[region] = (people[region] ?? 0) + v;
    }
  }
  return { people, inside, snapped };
}
