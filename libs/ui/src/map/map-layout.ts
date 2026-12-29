import type { MapNode } from './map-content';

/** Anordnung der Karte in Pixeln, ohne DOM. */

export type MapSide = 'center' | 'left' | 'right';

export interface PlacedNode {
  readonly node: MapNode;
  readonly x: number;
  readonly y: number;
  /** Auf welcher Seite der Mitte; der Name steht nach außen. */
  readonly side: MapSide;
  /** So breit darf der Name werden. */
  readonly labelWidth: number;
}

export interface MapLayout {
  /** Mindestens so groß wie die Ansicht; ist die Karte größer, lässt sie sich scrollen. */
  readonly width: number;
  readonly height: number;
  /** Höhe einer Zeile; ab `ROOMY_ROW` passen zwei Zeilen Text hinein. */
  readonly row: number;
  readonly nodes: readonly PlacedNode[];
}

export interface MapSize {
  readonly width: number;
  readonly height: number;
}

const ROW_MIN = 32;
const ROW_MAX = 76;
/** Ab dieser Zeilenhöhe darf ein langer Name umbrechen. */
export const ROOMY_ROW = 48;
const PADDING = 36;
const LABEL_MIN = 96;
const LABEL_MAX = 260;
/** Von einer Ebene zur nächsten; dazwischen steht der Name der inneren. */
const STEP_MIN = 150;
/** Lässt sich die Karte ohnehin nur scrollend zeigen, spart sie nicht mehr an den Namen. */
const LABEL_ROOMY = 170;
/** Abstand vom Punkt bis zum Namen und Platz für den Knopf „+3“ dahinter. */
const LABEL_GAP = 14;
const EXPAND_WIDTH = 46;
/** Auf einem Handy ist neben der Mitte nur auf einer Seite Platz für Namen. */
const ONE_SIDED_BELOW = 480;
/** Breite des Feldes in der Mitte; die Fäden beginnen an seinen Seiten. */
export const CENTER_WIDTH = 152;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Verteilt die Karte links und rechts der Mitte. Jeder Name bekommt eine eigene Zeile, deshalb
 * überdeckt sich auch bei vielen Verbindungen nichts; ein Bogen hält das Bild zusammen. Gleiche
 * Umgebung, gleiches Bild: Wer eine Notiz wieder öffnet, findet alles am selben Platz. In einer
 * schmalen Ansicht rückt die Mitte an den linken Rand, und alles steht rechts davon.
 */
export function layoutMap(nodes: readonly MapNode[], size: MapSize): MapLayout {
  const [center] = nodes;
  if (!center) return { ...size, row: ROW_MAX, nodes: [] };

  const children = new Map<string, MapNode[]>();
  const depth = Math.max(1, ...nodes.map((node) => node.level));
  const expandWidth = nodes.some((node) => node.level === depth && node.hidden > 0)
    ? EXPAND_WIDTH
    : 0;
  for (const node of nodes) {
    if (node.parent === null) continue;
    const siblings = children.get(node.parent) ?? [];
    children.set(node.parent, [...siblings, node]);
  }
  const rows = new Map<string, number>();
  const countRows = (node: MapNode): number => {
    const below = (children.get(node.path) ?? []).reduce((sum, child) => sum + countRows(child), 0);
    const own = Math.max(1, below);
    rows.set(node.path, own);
    return own;
  };
  const total = countRows(center);
  const isOneSided = size.width < ONE_SIDED_BELOW;
  const rowsOf = (list: readonly MapNode[]) =>
    list.reduce((sum, node) => sum + (rows.get(node.path) ?? 1), 0);

  // Im Uhrzeigersinn: rechts von oben nach unten, links von unten nach oben. Was in der
  // Reihenfolge nebeneinander steht, bleibt es so auch auf der Karte.
  const right: MapNode[] = [];
  const left: MapNode[] = [];
  let used = 0;
  for (const node of children.get(center.path) ?? []) {
    const own = rows.get(node.path) ?? 1;
    if (isOneSided || right.length === 0 || used + own / 2 <= total / 2) right.push(node);
    else left.unshift(node);
    used += own;
  }

  const most = Math.max(1, rowsOf(right), rowsOf(left));
  const height = Math.max(size.height, most * ROW_MIN + 2 * PADDING);
  const row = clamp((height - 2 * PADDING) / most, ROW_MIN, ROW_MAX);

  const edge = CENTER_WIDTH / 2;
  const half = isOneSided ? size.width - edge - PADDING : size.width / 2 - PADDING / 2;
  const radius = clamp(size.width * (depth === 1 ? 0.15 : 0.12), edge + 56, edge + 130);
  const outer = depth - 1;
  // Was bis zum Rand bleibt, teilt sich auf die Namen aller Ebenen auf.
  const rest = half - radius - LABEL_GAP - expandWidth;
  const hasInnerExpand = nodes.some(
    (node) => node.level > 0 && node.hidden > 0 && children.has(node.path),
  );
  const stepMin = STEP_MIN + (hasInnerExpand ? EXPAND_WIDTH : 0);
  const fits = rest >= outer * stepMin + LABEL_MIN;
  const step = fits
    ? clamp(rest / depth + 20, stepMin, LABEL_MAX)
    : stepMin + LABEL_ROOMY - LABEL_MIN;
  const reach = fits
    ? half
    : radius + outer * step + LABEL_GAP + (outer > 0 ? LABEL_ROOMY : LABEL_MIN) + expandWidth;
  const start = edge + PADDING / 2;
  const width = Math.max(
    size.width,
    (isOneSided ? start + reach : 2 * reach + PADDING / 2) + PADDING / 2,
  );
  const cx = isOneSided ? start : width / 2;
  const cy = height / 2;

  const placed: PlacedNode[] = [
    { node: center, x: cx, y: cy, side: 'center', labelWidth: CENTER_WIDTH },
  ];
  for (const [side, list] of [
    ['right', right],
    ['left', left],
  ] as const) {
    const direction = side === 'right' ? 1 : -1;
    const span = Math.max(1, (rowsOf(list) * row) / 2);
    const place = (group: readonly MapNode[], top: number, from: number | null) => {
      let y = top;
      for (const node of group) {
        const own = (rows.get(node.path) ?? 1) * row;
        const middle = y + own / 2;
        const bend = Math.sqrt(Math.max(0, 1 - ((middle - cy) / (span + row)) ** 2));
        const distance = from === null ? edge + (radius - edge) * (0.5 + 0.5 * bend) : from + step;
        const below = children.get(node.path) ?? [];
        const room = below.length > 0 ? step : width - cx - distance - PADDING / 2;
        placed.push({
          node,
          x: cx + direction * distance,
          y: middle,
          side,
          labelWidth: clamp(room - LABEL_GAP - (node.hidden > 0 ? EXPAND_WIDTH : 0), 80, LABEL_MAX),
        });
        place(below, y, distance);
        y += own;
      }
    };
    place(list, cy - (rowsOf(list) * row) / 2, null);
  }
  return { width, height, row, nodes: placed };
}

/** Kleine Karte im Umfeld: die Verbindungen im Kreis, die Namen darunter. */
export function layoutMiniMap(nodes: readonly MapNode[], size: MapSize): MapLayout {
  const [center, ...around] = nodes;
  if (!center) return { ...size, row: 0, nodes: [] };
  // Die Namen hängen unter den Punkten, die Mitte sitzt deshalb etwas höher.
  const cx = size.width / 2;
  const cy = size.height * 0.44;
  const ry = size.height * 0.35;
  const labelWidth = Math.min(100, size.width * 0.34);
  const rx = (size.width - labelWidth) / 2;
  return {
    ...size,
    row: 0,
    nodes: [
      { node: center, x: cx, y: cy, side: 'center', labelWidth },
      ...around.map((node, index): PlacedNode => {
        // Etwas verdreht, damit nie zwei Namen genau auf der Höhe der Mitte stehen.
        const angle = -Math.PI / 2 + 0.5 + (index * 2 * Math.PI) / around.length;
        const x = cx + rx * Math.cos(angle);
        return {
          node,
          x,
          y: cy + ry * Math.sin(angle),
          side: x < cx ? 'left' : 'right',
          labelWidth,
        };
      }),
    ],
  };
}

export interface MapPoint {
  readonly x: number;
  readonly y: number;
}

const round = (value: number) => Math.round(value * 10) / 10;

/** Ein Faden der großen Karte: geht waagerecht los und kommt waagerecht an. */
export function threadPath(from: MapPoint, to: MapPoint): string {
  const middle = from.x + (to.x - from.x) * 0.55;
  return `M${round(from.x)} ${round(from.y)} C${round(middle)} ${round(from.y)} ${round(middle)} ${round(to.y)} ${round(to.x)} ${round(to.y)}`;
}

/** Ein leicht gebogener Faden, für die kleine Karte und für Verbindungen quer über die Karte. */
export function bentPath(from: MapPoint, to: MapPoint, bend: number): string {
  const x = (from.x + to.x) / 2 - (to.y - from.y) * bend;
  const y = (from.y + to.y) / 2 + (to.x - from.x) * bend;
  return `M${round(from.x)} ${round(from.y)} Q${round(x)} ${round(y)} ${round(to.x)} ${round(to.y)}`;
}

/** Dateinamen wie `Skript_Teil_2` dürfen nach dem Unterstrich umbrechen statt mitten im Wort. */
export function breakable(name: string): string {
  return name.replaceAll('_', '_\u200b');
}
