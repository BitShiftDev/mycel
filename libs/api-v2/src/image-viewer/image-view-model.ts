/** Breite und Höhe in CSS-Pixeln. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Lage des Bildes: linke obere Ecke im Sichtbereich und Maßstab zur natürlichen Größe. */
export interface ImageTransform {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}

/** Größter Maßstab; darüber sieht man nur noch einzelne Pixel. */
export const MAX_SCALE = 16;
/** Kleinster Maßstab, auch wenn das eingepasste Bild kleiner wäre. */
export const MIN_SCALE = 0.05;
/** Ein Schritt der Knöpfe und Tasten; zwei Schritte verdoppeln fast. */
export const ZOOM_STEP = 1.4;
/** Rand um das eingepasste Bild, damit es nicht an Leiste und Fensterkante stößt. */
export const FIT_MARGIN = 32;

/**
 * Maßstab, mit dem das ganze Bild in den Sichtbereich passt. Kleine Bilder bleiben in ihrer
 * natürlichen Größe, weil Hochrechnen sie nur unscharf macht.
 */
export function fitScale(image: Size, viewport: Size, margin = FIT_MARGIN): number {
  if (image.width <= 0 || image.height <= 0) return 1;
  const width = Math.max(1, viewport.width - 2 * margin);
  const height = Math.max(1, viewport.height - 2 * margin);
  return clampScale(Math.min(1, width / image.width, height / image.height));
}

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** Das Bild mittig im gegebenen Maßstab. */
export function centered(image: Size, viewport: Size, scale: number): ImageTransform {
  return {
    scale,
    x: (viewport.width - image.width * scale) / 2,
    y: (viewport.height - image.height * scale) / 2,
  };
}

/** Eingepasst und mittig: so öffnet die Ansicht. */
export function fitted(image: Size, viewport: Size): ImageTransform {
  return centered(image, viewport, fitScale(image, viewport));
}

/**
 * Hält das Bild im Bild: Ist es in einer Richtung kleiner als der Sichtbereich, steht es dort
 * mittig, sonst darf keine Kante über die gegenüberliegende Seite hinaus wandern (kein leerer
 * Streifen neben einem großen Bild).
 */
export function clampPan(transform: ImageTransform, image: Size, viewport: Size): ImageTransform {
  const axis = (offset: number, length: number, room: number) => {
    const size = length * transform.scale;
    if (size <= room) return (room - size) / 2;
    return Math.min(0, Math.max(room - size, offset));
  };
  return {
    scale: transform.scale,
    x: axis(transform.x, image.width, viewport.width),
    y: axis(transform.y, image.height, viewport.height),
  };
}

/** Zoomt auf `scale`, wobei der Bildpunkt unter `anchor` (im Sichtbereich) stehen bleibt. */
export function zoomTo(
  transform: ImageTransform,
  scale: number,
  anchor: Point,
  image: Size,
  viewport: Size,
): ImageTransform {
  const next = clampScale(scale);
  const ratio = next / transform.scale;
  return clampPan(
    {
      scale: next,
      x: anchor.x - (anchor.x - transform.x) * ratio,
      y: anchor.y - (anchor.y - transform.y) * ratio,
    },
    image,
    viewport,
  );
}

/** Verschiebt um `dx`/`dy` Pixel des Sichtbereichs. */
export function panBy(
  transform: ImageTransform,
  dx: number,
  dy: number,
  image: Size,
  viewport: Size,
): ImageTransform {
  return clampPan({ ...transform, x: transform.x + dx, y: transform.y + dy }, image, viewport);
}

/**
 * Ziel des Doppelklicks im Bild: Ist es eingepasst (oder kleiner), auf 100 % an der Stelle des
 * Klicks; ist es kleiner als der Sichtbereich schon in voller Größe, auf das Doppelte; sonst
 * zurück auf eingepasst.
 */
export function toggleZoom(
  transform: ImageTransform,
  anchor: Point,
  image: Size,
  viewport: Size,
): ImageTransform {
  const fit = fitScale(image, viewport);
  if (transform.scale > fit + 1e-6) return fitted(image, viewport);
  const target = fit < 1 ? 1 : fit * 2;
  return zoomTo(transform, target, anchor, image, viewport);
}

/** Maßstab als Text für die Leiste, etwa „37 %“. */
export function formatScale(scale: number): string {
  return `${Math.round(scale * 100)} %`;
}

/** Faktor für ein Mausrad-Ereignis; Touchpads liefern viele kleine Schritte. */
export function wheelFactor(deltaY: number, deltaMode: number): number {
  // Zeilen (Modus 1) und Seiten (Modus 2) grob in Pixel umrechnen.
  const pixels = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 400 : deltaY;
  return Math.exp(-Math.max(-200, Math.min(200, pixels)) * 0.002);
}
