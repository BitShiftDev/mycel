import type { GraphColor } from '@mycel/core';
import type { GraphData, GraphNodeKind } from '@mycel/core/graph';
import type { GraphCamera, Viewport } from './graph-camera';

/**
 * Was die Graph-Ansicht zeichnet, unabhängig vom Zeichenwerkzeug (Bauplan 5, P4: Graph). Der
 * PixiJS-Renderer setzt das nur um; Größen, Hervorhebung und Treffer stehen hier und sind ohne
 * WebGL testbar.
 */

/** Farbe als Zahl `0xRRGGBB` mit Deckkraft, so wie PixiJS sie nimmt. */
export interface SceneColor {
  readonly rgb: number;
  readonly alpha: number;
}

/** Farben aus den Rollen bzw. den Theme-Klassen (`.graph-view.color-fill` …). */
export interface GraphPalette {
  readonly node: SceneColor;
  readonly focused: SceneColor;
  readonly tag: SceneColor;
  readonly attachment: SceneColor;
  readonly unresolved: SceneColor;
  readonly line: SceneColor;
  readonly highlightFill: SceneColor;
  readonly highlightLine: SceneColor;
  readonly arrow: SceneColor;
  readonly text: SceneColor;
}

export interface SceneDisplay {
  readonly showArrow: boolean;
  readonly textFadeMultiplier: number;
  readonly nodeSizeMultiplier: number;
  readonly lineSizeMultiplier: number;
}

/** Alles für ein Bild. */
export interface GraphFrame {
  readonly data: GraphData;
  readonly positions: Float32Array;
  readonly camera: GraphCamera;
  readonly viewport: Viewport;
  readonly palette: GraphPalette;
  readonly display: SceneDisplay;
  /** Farbgruppe je Knoten oder −1 (`colorGroupIndices`). */
  readonly groups: Int16Array;
  readonly groupColors: readonly GraphColor[];
  /** Knoten unter dem Zeiger oder −1; er und seine Nachbarn werden hervorgehoben. */
  readonly hovered: number;
  /** Notiz im aktiven Tab bzw. Mittelpunkt des lokalen Graphen, oder −1. */
  readonly focused: number;
  readonly fontFamily: string;
}

/** Radius in Weltkoordinaten: wächst mit der Wurzel der Verbindungen. */
export function nodeRadius(degree: number, multiplier: number): number {
  return (3 + Math.sqrt(degree) * 1.5) * multiplier;
}

/** Radius auf dem Bildschirm, nie kleiner als ein erkennbarer Punkt. */
export function screenRadius(degree: number, multiplier: number, scale: number): number {
  return Math.max(1.5, nodeRadius(degree, multiplier) * scale);
}

/**
 * Deckkraft der Beschriftungen bei einer Vergrößerung. `textFadeMultiplier` verschiebt die
 * Schwelle: −3 zeigt Namen schon weit herausgezoomt, 3 erst nah.
 */
export function labelAlpha(scale: number, textFadeMultiplier: number): number {
  const threshold = 0.8 * Math.pow(1.6, textFadeMultiplier);
  return Math.min(1, Math.max(0, (scale - threshold) / (threshold * 0.5)));
}

/** Nachbarn je Knoten, in beide Richtungen. */
export function neighboursOf(data: GraphData): readonly number[][] {
  const result = data.nodes.map((): number[] => []);
  for (const { source, target } of data.links) {
    result[source]?.push(target);
    result[target]?.push(source);
  }
  return result;
}

/**
 * Knoten an einem Weltpunkt: der nächste, dessen Kreis (mindestens `tolerance` groß) den Punkt
 * enthält; −1, wenn keiner.
 */
export function nodeAt(
  data: GraphData,
  positions: Float32Array,
  x: number,
  y: number,
  multiplier: number,
  tolerance: number,
): number {
  let best = -1;
  let bestDistance = Infinity;
  const count = Math.min(data.nodes.length, positions.length / 2);
  for (let i = 0; i < count; i++) {
    const dx = (positions[i * 2] ?? 0) - x;
    const dy = (positions[i * 2 + 1] ?? 0) - y;
    const distance = Math.hypot(dx, dy);
    const radius = Math.max(tolerance, nodeRadius(data.nodes[i]?.degree ?? 0, multiplier));
    if (distance <= radius && distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  }
  return best;
}

/** Grundfarbe eines Knotens nach Art, Gruppe und Fokus. */
export function nodeColor(
  kind: GraphNodeKind,
  group: number,
  focused: boolean,
  palette: GraphPalette,
  groupColors: readonly GraphColor[],
): SceneColor {
  if (focused) return palette.focused;
  const groupColor = group >= 0 ? groupColors[group] : undefined;
  if (groupColor) return { rgb: groupColor.rgb, alpha: groupColor.a };
  switch (kind) {
    case 'tag':
      return palette.tag;
    case 'attachment':
      return palette.attachment;
    case 'unresolved':
      return palette.unresolved;
    case 'note':
      return palette.node;
  }
}

/** Deckkraft für Abgeblendetes, während ein Knoten hervorgehoben ist. */
export const FADED_ALPHA = 0.15;

/**
 * Welche Knoten beschriftet werden: sichtbare zuerst nach Verbindungen, höchstens `limit`.
 * Hervorgehobene und der fokussierte Knoten stehen immer vorn und sind auch beim Herauszoomen
 * lesbar.
 */
export function labelledNodes(
  frame: GraphFrame,
  neighbours: readonly number[][],
  limit: number,
): number[] {
  const { data, positions, camera, viewport } = frame;
  const always = new Set<number>();
  if (frame.focused >= 0) always.add(frame.focused);
  if (frame.hovered >= 0) {
    always.add(frame.hovered);
    for (const neighbour of neighbours[frame.hovered] ?? []) always.add(neighbour);
  }
  const fade = labelAlpha(camera.scale, frame.display.textFadeMultiplier);
  const candidates: number[] = [];
  if (fade > 0) {
    const halfWidth = viewport.width / 2 / camera.scale;
    const halfHeight = viewport.height / 2 / camera.scale;
    const count = Math.min(data.nodes.length, positions.length / 2);
    for (let i = 0; i < count; i++) {
      if (always.has(i)) continue;
      const x = positions[i * 2] ?? 0;
      const y = positions[i * 2 + 1] ?? 0;
      if (Math.abs(x - camera.x) > halfWidth + 50 || Math.abs(y - camera.y) > halfHeight + 50)
        continue;
      candidates.push(i);
    }
    candidates.sort((a, b) => (data.nodes[b]?.degree ?? 0) - (data.nodes[a]?.degree ?? 0));
  }
  return [...always, ...candidates].slice(0, Math.max(limit, always.size));
}

/**
 * Farbe für `Particle.color` von PixiJS: Blau, Grün, Rot von hoch nach niedrig und die Deckkraft
 * im obersten Byte (`0xAABBGGRR`), wie PixiJS sie an die Grafikkarte gibt.
 */
export function particleColor(color: SceneColor, factor = 1): number {
  const alpha = Math.round(Math.min(1, Math.max(0, color.alpha * factor)) * 255);
  const r = (color.rgb >> 16) & 0xff;
  const g = (color.rgb >> 8) & 0xff;
  const b = color.rgb & 0xff;
  // Vorzeichenlos, weil die Deckkraft im obersten Bit landen kann.
  return ((alpha << 24) | (b << 16) | (g << 8) | r) >>> 0;
}
