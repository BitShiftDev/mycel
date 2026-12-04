/**
 * Ausschnitt der Graph-Ansicht: welcher Punkt der Welt in der Mitte liegt und wie groß.
 * Weltkoordinaten sind die Positionen aus dem Layout, Bildschirmkoordinaten CSS-Pixel im
 * Zeichenbereich.
 */
export interface GraphCamera {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
}

export interface Viewport {
  readonly width: number;
  readonly height: number;
}

export const MIN_SCALE = 0.02;
export const MAX_SCALE = 8;

export const INITIAL_CAMERA: GraphCamera = { x: 0, y: 0, scale: 1 };

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

export function worldToScreen(
  camera: GraphCamera,
  viewport: Viewport,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: (x - camera.x) * camera.scale + viewport.width / 2,
    y: (y - camera.y) * camera.scale + viewport.height / 2,
  };
}

export function screenToWorld(
  camera: GraphCamera,
  viewport: Viewport,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: (x - viewport.width / 2) / camera.scale + camera.x,
    y: (y - viewport.height / 2) / camera.scale + camera.y,
  };
}

/** Verschiebt um Bildschirmpixel; der Graph folgt der Hand. */
export function panBy(camera: GraphCamera, dx: number, dy: number): GraphCamera {
  return { ...camera, x: camera.x - dx / camera.scale, y: camera.y - dy / camera.scale };
}

/** Zoomt um `factor`; der Weltpunkt unter `(sx, sy)` bleibt dabei an seiner Stelle. */
export function zoomAt(
  camera: GraphCamera,
  viewport: Viewport,
  factor: number,
  sx = viewport.width / 2,
  sy = viewport.height / 2,
): GraphCamera {
  const scale = clampScale(camera.scale * factor);
  const anchor = screenToWorld(camera, viewport, sx, sy);
  return {
    scale,
    x: anchor.x - (sx - viewport.width / 2) / scale,
    y: anchor.y - (sy - viewport.height / 2) / scale,
  };
}

/** Kleinstes Rechteck um alle Positionen (`x0, y0, x1, y1 …`); `null` ohne Knoten. */
export function boundsOf(
  positions: Float32Array,
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  if (positions.length < 2) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < positions.length; i += 2) {
    const x = positions[i] ?? 0;
    const y = positions[i + 1] ?? 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Ausschnitt, der alle Knoten mit Rand zeigt. Einzelne Knoten werden nicht riesig: Weiter als
 * `maxScale` zoomt das Einpassen nicht hinein.
 */
export function fitCamera(
  positions: Float32Array,
  viewport: Viewport,
  padding = 48,
  maxScale = 2,
): GraphCamera {
  const bounds = boundsOf(positions);
  if (!bounds || viewport.width <= 0 || viewport.height <= 0) return INITIAL_CAMERA;
  const width = Math.max(1, bounds.maxX - bounds.minX);
  const height = Math.max(1, bounds.maxY - bounds.minY);
  const usableWidth = Math.max(1, viewport.width - padding * 2);
  const usableHeight = Math.max(1, viewport.height - padding * 2);
  const scale = clampScale(Math.min(usableWidth / width, usableHeight / height, maxScale));
  return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2, scale };
}
