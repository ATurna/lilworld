/** Map projection and camera maths. Pure functions; no PixiJS or DOM. */

/** Equirectangular projection scaled for ~35°N (D13): x = lon·cos(35°), y = −lat. */
export const PROJECTION_K = Math.cos((35 * Math.PI) / 180);

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** screen = world · scale + (x, y) */
export interface Camera {
  x: number;
  y: number;
  scale: number;
}

export interface ZoomLimits {
  min: number;
  max: number;
}

/** Projects a flat [lon, lat, ...] ring into `out` as flat [x, y, ...] world coordinates. */
export function projectRing(lonLat: readonly number[], out: number[]): void {
  for (let i = 0; i < lonLat.length; i += 2) {
    out[i] = (lonLat[i] ?? 0) * PROJECTION_K;
    out[i + 1] = -(lonLat[i + 1] ?? 0);
  }
}

/** Camera that fits `bounds` inside a viewport, with a small margin. */
export function fitCamera(bounds: Bounds, width: number, height: number): Camera {
  const w = bounds.maxX - bounds.minX;
  const h = bounds.maxY - bounds.minY;
  const scale = Math.min(width / w, height / h) * 0.95;
  return {
    scale,
    x: width / 2 - ((bounds.minX + bounds.maxX) / 2) * scale,
    y: height / 2 - ((bounds.minY + bounds.maxY) / 2) * scale,
  };
}

/** Zooms by `factor` around screen point (sx, sy), keeping that point fixed; scale is clamped. */
export function zoomAt(
  cam: Camera,
  sx: number,
  sy: number,
  factor: number,
  limits: ZoomLimits,
): void {
  const scale = Math.min(limits.max, Math.max(limits.min, cam.scale * factor));
  const wx = (sx - cam.x) / cam.scale;
  const wy = (sy - cam.y) / cam.scale;
  cam.scale = scale;
  cam.x = sx - wx * scale;
  cam.y = sy - wy * scale;
}

/** Keeps at least `margin` screen pixels of the map inside the viewport. */
export function clampPan(
  cam: Camera,
  bounds: Bounds,
  width: number,
  height: number,
  margin: number,
): void {
  const left = bounds.minX * cam.scale;
  const right = bounds.maxX * cam.scale;
  const top = bounds.minY * cam.scale;
  const bottom = bounds.maxY * cam.scale;
  cam.x = Math.min(width - margin - left, Math.max(margin - right, cam.x));
  cam.y = Math.min(height - margin - top, Math.max(margin - bottom, cam.y));
}

/** Screen point → [lon, lat] through the camera and the inverse projection. */
export function screenToLonLat(cam: Camera, sx: number, sy: number): [number, number] {
  const wx = (sx - cam.x) / cam.scale;
  const wy = (sy - cam.y) / cam.scale;
  return [wx / PROJECTION_K, -wy];
}
