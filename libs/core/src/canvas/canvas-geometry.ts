/**
 * Geometrie des Canvas als reine Funktionen in Weltkoordinaten (Bauplan 5, P4): Rechtecke,
 * Ansatzpunkte und Verlauf der Verbindungen.
 */
import type { CanvasEdge, CanvasNode, CanvasSide } from './canvas-data';

export interface CanvasPoint {
  readonly x: number;
  readonly y: number;
}

export interface CanvasRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const CANVAS_SIDES: readonly CanvasSide[] = ['top', 'right', 'bottom', 'left'];

export function centerOf(rect: CanvasRect): CanvasPoint {
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

export function rectFromPoints(a: CanvasPoint, b: CanvasPoint): CanvasRect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

export function containsPoint(rect: CanvasRect, point: CanvasPoint): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

export function containsRect(outer: CanvasRect, inner: CanvasRect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

export function intersects(a: CanvasRect, b: CanvasRect): boolean {
  return (
    a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height
  );
}

/** Umschließendes Rechteck; `null` ohne Eingaben. */
export function boundingBox(rects: readonly CanvasRect[]): CanvasRect | null {
  if (rects.length === 0) return null;
  const left = Math.min(...rects.map((rect) => rect.x));
  const top = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.width));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Mitte der Seite eines Rechtecks. */
export function anchorPoint(rect: CanvasRect, side: CanvasSide): CanvasPoint {
  const center = centerOf(rect);
  switch (side) {
    case 'top':
      return { x: center.x, y: rect.y };
    case 'right':
      return { x: rect.x + rect.width, y: center.y };
    case 'bottom':
      return { x: center.x, y: rect.y + rect.height };
    case 'left':
      return { x: rect.x, y: center.y };
  }
}

/** Die Seite, die einem Punkt am nächsten liegt. */
export function nearestSide(rect: CanvasRect, point: CanvasPoint): CanvasSide {
  let best: CanvasSide = 'top';
  let bestDistance = Infinity;
  for (const side of CANVAS_SIDES) {
    const anchor = anchorPoint(rect, side);
    const distance = Math.hypot(anchor.x - point.x, anchor.y - point.y);
    if (distance < bestDistance) {
      best = side;
      bestDistance = distance;
    }
  }
  return best;
}

const NORMALS: Readonly<Record<CanvasSide, CanvasPoint>> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

export const OPPOSITE_SIDE: Readonly<Record<CanvasSide, CanvasSide>> = {
  top: 'bottom',
  right: 'left',
  bottom: 'top',
  left: 'right',
};

/** Kubische Bézierkurve einer Verbindung. */
export interface EdgeCurve {
  readonly from: CanvasPoint;
  readonly control1: CanvasPoint;
  readonly control2: CanvasPoint;
  readonly to: CanvasPoint;
  readonly fromSide: CanvasSide;
  readonly toSide: CanvasSide;
}

/** Wie weit die Stützpunkte höchstens und mindestens aus der Seite herausragen. */
const MIN_REACH = 40;
const MAX_REACH = 200;

export function curveBetween(
  from: CanvasPoint,
  fromSide: CanvasSide,
  to: CanvasPoint,
  toSide: CanvasSide,
): EdgeCurve {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const reach = Math.min(MAX_REACH, Math.max(MIN_REACH, distance / 2));
  const control = (point: CanvasPoint, side: CanvasSide): CanvasPoint => ({
    x: point.x + NORMALS[side].x * reach,
    y: point.y + NORMALS[side].y * reach,
  });
  return {
    from,
    control1: control(from, fromSide),
    control2: control(to, toSide),
    to,
    fromSide,
    toSide,
  };
}

/** Verlauf einer Kante; fehlende Seiten ergeben sich aus der Lage der Knoten zueinander. */
export function edgeCurve(edge: CanvasEdge, from: CanvasNode, to: CanvasNode): EdgeCurve {
  const fromSide = edge.fromSide ?? nearestSide(from, centerOf(to));
  const toSide = edge.toSide ?? nearestSide(to, centerOf(from));
  return curveBetween(anchorPoint(from, fromSide), fromSide, anchorPoint(to, toSide), toSide);
}

export function curvePath(curve: EdgeCurve): string {
  const { from, control1, control2, to } = curve;
  return (
    `M ${from.x} ${from.y} C ${control1.x} ${control1.y}, ` +
    `${control2.x} ${control2.y}, ${to.x} ${to.y}`
  );
}

/** Punkt auf der Kurve bei `t` von 0 bis 1, etwa die Mitte für die Beschriftung. */
export function pointOnCurve(curve: EdgeCurve, t: number): CanvasPoint {
  const u = 1 - t;
  const weights = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  const points = [curve.from, curve.control1, curve.control2, curve.to];
  return {
    x: points.reduce((sum, point, index) => sum + point.x * (weights[index] ?? 0), 0),
    y: points.reduce((sum, point, index) => sum + point.y * (weights[index] ?? 0), 0),
  };
}

export function snapTo(value: number, grid: number): number {
  return grid > 0 ? Math.round(value / grid) * grid : Math.round(value);
}
