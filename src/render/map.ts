/** Draws province shapes once; pan/zoom only move the container (CLAUDE.md performance rules). */
import { Container, Graphics } from 'pixi.js';
import { projectRing, type Bounds } from './camera';
import { PLAIN_LAND } from './modes';

export interface ProvinceAsset {
  id: number;
  /** Modern region name (D13). */
  name: string;
  /** Modern country (orientation only). */
  country: string;
  /** Other modern countries merged into this province, e.g. Monaco. */
  otherCountries?: string[];
  areaKm2: number;
  /** Polygons (largest first) → rings (first = outer) → flat [lon, lat, ...]. */
  polygons: number[][][];
}

export interface MapAsset {
  source: string;
  provinces: ProvinceAsset[];
}

/** Fills are drawn white once; colour comes from `tint`, so highlights never rebuild geometry. */
export const TINT = {
  land: PLAIN_LAND,
  hover: 0xe6d6a2,
  selected: 0xf0c060,
} as const;
const BORDER = 0x5a4e36;

export async function loadMapAsset(url: string): Promise<MapAsset> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load map (${String(res.status)})`);
  return (await res.json()) as MapAsset;
}

export interface MapView {
  container: Container;
  bounds: Bounds;
  provinceGraphics: Graphics[];
}

export function buildMapView(asset: MapAsset): MapView {
  const container = new Container();
  const provinceGraphics: Graphics[] = [];
  const bounds: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

  const fills = new Container();
  const borders = new Container();
  container.addChild(fills, borders);

  for (const province of asset.provinces) {
    const g = new Graphics();
    const lines = new Graphics();
    for (const polygon of province.polygons) {
      for (let r = 0; r < polygon.length; r++) {
        const ring = polygon[r] ?? [];
        const pts = new Array<number>(ring.length);
        projectRing(ring, pts);
        g.poly(pts, true);
        if (r === 0) {
          g.fill(0xffffff);
          for (let i = 0; i < pts.length; i += 2) {
            const x = pts[i] ?? 0;
            const y = pts[i + 1] ?? 0;
            if (x < bounds.minX) bounds.minX = x;
            if (x > bounds.maxX) bounds.maxX = x;
            if (y < bounds.minY) bounds.minY = y;
            if (y > bounds.maxY) bounds.maxY = y;
          }
        } else {
          g.cut();
        }
        lines.poly(pts, true).stroke({ width: 1, color: BORDER, pixelLine: true });
      }
    }
    // Fills and 1px lines live in separate objects: mixing them in one Graphics breaks WebGL batching.
    g.tint = TINT.land;
    fills.addChild(g);
    borders.addChild(lines);
    provinceGraphics.push(g);
  }

  return { container, bounds, provinceGraphics };
}
