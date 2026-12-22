import type { CanvasPoint, CanvasRect } from '@mycel/core/canvas';

/** Ausschnitt des Canvas: Bildschirm = Welt × `zoom` + (`x`, `y`). */
export interface CanvasCamera {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
}

export interface CanvasSize {
  readonly width: number;
  readonly height: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;

/** Rand um den Inhalt beim Einpassen, in Bildschirmpunkten. */
const FIT_PADDING = 60;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function toWorld(camera: CanvasCamera, screen: CanvasPoint): CanvasPoint {
  return { x: (screen.x - camera.x) / camera.zoom, y: (screen.y - camera.y) / camera.zoom };
}

export function toScreen(camera: CanvasCamera, world: CanvasPoint): CanvasPoint {
  return { x: world.x * camera.zoom + camera.x, y: world.y * camera.zoom + camera.y };
}

/** Zoomt so, dass der Punkt unter `screen` liegen bleibt. */
export function zoomAt(camera: CanvasCamera, screen: CanvasPoint, factor: number): CanvasCamera {
  const zoom = clampZoom(camera.zoom * factor);
  const world = toWorld(camera, screen);
  return { zoom, x: screen.x - world.x * zoom, y: screen.y - world.y * zoom };
}

/** Zeigt `box` mittig und ganz; vergrößert dabei nie über 100 %. */
export function fitCamera(box: CanvasRect | null, size: CanvasSize): CanvasCamera {
  if (!box) return { x: size.width / 2, y: size.height / 2, zoom: 1 };
  const zoom = clampZoom(
    Math.min(
      1,
      (size.width - 2 * FIT_PADDING) / Math.max(1, box.width),
      (size.height - 2 * FIT_PADDING) / Math.max(1, box.height),
    ),
  );
  return {
    zoom,
    x: size.width / 2 - (box.x + box.width / 2) * zoom,
    y: size.height / 2 - (box.y + box.height / 2) * zoom,
  };
}

/** Der sichtbare Bereich in Weltkoordinaten, um `margin` Bildschirmpunkte erweitert. */
export function visibleRect(camera: CanvasCamera, size: CanvasSize, margin = 0): CanvasRect {
  const start = toWorld(camera, { x: -margin, y: -margin });
  return {
    x: start.x,
    y: start.y,
    width: (size.width + 2 * margin) / camera.zoom,
    height: (size.height + 2 * margin) / camera.zoom,
  };
}
