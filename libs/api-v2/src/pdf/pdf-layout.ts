/** Rechnungen der PDF-Ansicht ohne DOM: Zoomstufen, Einpassen und sichtbare Seiten. */

/** PDF misst in Punkten (72 je Zoll), CSS in Pixeln (96 je Zoll); 100 % zeigt wahre Größe. */
export const CSS_UNITS = 96 / 72;

export const MIN_SCALE = 0.25;
export const MAX_SCALE = 5;
export const ZOOM_STEPS = [
  0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5,
] as const;

/** Auf die Breite, auf die ganze Seite oder ein fester Maßstab (1 = 100 %). */
export type PdfZoom = 'page-width' | 'page-fit' | number;
export const DEFAULT_ZOOM: PdfZoom = 'page-width';

/** Obergrenze je gezeichneter Seite; darüber wird gröber gezeichnet statt Speicher zu fressen. */
const MAX_CANVAS_PIXELS = 16_777_216;

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Lage einer Seite im rollenden Bereich. */
export interface PageBox {
  readonly top: number;
  readonly height: number;
}

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** Zoom aus gespeichertem Zustand; `null`, wenn dort nichts Brauchbares steht. */
export function parseZoom(value: unknown): PdfZoom | null {
  if (value === 'page-width' || value === 'page-fit') return value;
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? clampScale(value)
    : null;
}

/** Nächste Stufe über (`1`) oder unter (`-1`) dem Maßstab. */
export function nextZoomStep(scale: number, direction: 1 | -1): number {
  // Etwas Spiel, damit etwa 0,999 nach einem Einpassen nicht auf „100 %“ springt.
  const next =
    direction > 0
      ? ZOOM_STEPS.find((step) => step > scale * 1.01)
      : [...ZOOM_STEPS].reverse().find((step) => step < scale * 0.99);
  return next ?? (direction > 0 ? MAX_SCALE : MIN_SCALE);
}

/**
 * Maßstab zu einem Zoom. `page` ist die Seitengröße bei 100 %, `viewport` der sichtbare Bereich
 * samt `margin` an jeder Seite. Ohne Größe, etwa in einem verdeckten Tab, gilt 100 %.
 */
export function fitScale(zoom: PdfZoom, page: Size, viewport: Size, margin: number): number {
  if (typeof zoom === 'number') return clampScale(zoom);
  const width = viewport.width - 2 * margin;
  const height = viewport.height - 2 * margin;
  if (width <= 0 || page.width <= 0 || page.height <= 0) return 1;
  const byWidth = width / page.width;
  if (zoom === 'page-width' || height <= 0) return clampScale(byWidth);
  return clampScale(Math.min(byWidth, height / page.height));
}

/** Index der ersten Seite, deren Unterkante unter `y` liegt; Seiten stehen untereinander. */
function firstBelow(count: number, boxOf: (index: number) => PageBox, y: number): number {
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    const box = boxOf(middle);
    if (box.top + box.height > y) high = middle;
    else low = middle + 1;
  }
  return low;
}

/** Erste und letzte Seite, die den Bereich `top`..`bottom` berühren; `count` mindestens 1. */
export function visiblePages(
  count: number,
  boxOf: (index: number) => PageBox,
  top: number,
  bottom: number,
): readonly [number, number] {
  const first = firstBelow(count, boxOf, top);
  let last = first;
  while (last + 1 < count && boxOf(last + 1).top < bottom) last++;
  return [first, last];
}

/** Die Seite, die den größten Teil des sichtbaren Bereichs füllt; bei Gleichstand die obere. */
export function mostVisiblePage(
  count: number,
  boxOf: (index: number) => PageBox,
  top: number,
  bottom: number,
): number {
  const [first, last] = visiblePages(count, boxOf, top, bottom);
  let best = first;
  let bestShare = -1;
  for (let index = first; index <= last; index++) {
    const box = boxOf(index);
    const share = Math.min(bottom, box.top + box.height) - Math.max(top, box.top);
    if (share > bestShare) {
      best = index;
      bestShare = share;
    }
  }
  return best;
}

/** Welche Stelle welcher Seite oben steht; `offset` ist der Anteil der Seitenhöhe. */
export interface ScrollAnchor {
  readonly index: number;
  readonly offset: number;
}

export function anchorAt(
  count: number,
  boxOf: (index: number) => PageBox,
  scrollTop: number,
): ScrollAnchor {
  const index = firstBelow(count, boxOf, scrollTop);
  const box = boxOf(index);
  return { index, offset: box.height > 0 ? (scrollTop - box.top) / box.height : 0 };
}

export function clampPage(page: number, count: number): number {
  return Math.min(Math.max(1, Math.round(page) || 1), Math.max(1, count));
}

/** Gerätepixel je CSS-Pixel, begrenzt auf die größte Zeichenfläche. */
export function outputScale(size: Size, devicePixelRatio: number): number {
  const ratio = devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.min(ratio, Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, size.width * size.height)));
}
