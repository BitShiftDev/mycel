/**
 * Das Format JSON Canvas (Bauplan 5, P4: Canvas; Bauplan 7), nach der offenen Spezifikation auf
 * jsoncanvas.org und den Typen in `obsidian/canvas.d.ts`.
 *
 * Dateien sind die Wahrheit (Bauplan 1, Grundsatz 1): Unbekannte Schlüssel bleiben an Knoten,
 * Kanten und am Dokument erhalten, damit Mycel nichts löscht, was andere Programme oder Plugins
 * hineingeschrieben haben.
 */
import { t } from '@mycel/i18n';

export type CanvasSide = 'top' | 'right' | 'bottom' | 'left';
export type CanvasEnd = 'none' | 'arrow';
export type CanvasBackgroundStyle = 'cover' | 'ratio' | 'repeat';

/** Farbe als Vorgabe `'1'` bis `'6'` oder als eigener Wert in Hex-Schreibweise. */
export type CanvasColorValue = string;

interface CanvasNodeBase {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly color?: CanvasColorValue;
  readonly [key: string]: unknown;
}

export interface CanvasTextNode extends CanvasNodeBase {
  readonly type: 'text';
  readonly text: string;
}

export interface CanvasFileNode extends CanvasNodeBase {
  readonly type: 'file';
  /** Pfad im Vault. */
  readonly file: string;
  /** Überschrift oder Block, beginnt mit `#`. */
  readonly subpath?: string;
}

export interface CanvasLinkNode extends CanvasNodeBase {
  readonly type: 'link';
  readonly url: string;
}

export interface CanvasGroupNode extends CanvasNodeBase {
  readonly type: 'group';
  readonly label?: string;
  /** Pfad eines Hintergrundbilds im Vault. */
  readonly background?: string;
  readonly backgroundStyle?: CanvasBackgroundStyle;
}

export type CanvasNode = CanvasTextNode | CanvasFileNode | CanvasLinkNode | CanvasGroupNode;

export interface CanvasEdge {
  readonly id: string;
  readonly fromNode: string;
  readonly fromSide?: CanvasSide;
  /** Standard `none`. */
  readonly fromEnd?: CanvasEnd;
  readonly toNode: string;
  readonly toSide?: CanvasSide;
  /** Standard `arrow`. */
  readonly toEnd?: CanvasEnd;
  readonly color?: CanvasColorValue;
  readonly label?: string;
  readonly [key: string]: unknown;
}

export interface CanvasDocument {
  /** In Zeichenreihenfolge: Spätere Knoten liegen oben. */
  readonly nodes: readonly CanvasNode[];
  readonly edges: readonly CanvasEdge[];
  /** Übrige Schlüssel der Datei, unverändert. */
  readonly extra: Readonly<Record<string, unknown>>;
  /**
   * Einträge aus `nodes` und `edges`, die Mycel nicht versteht (etwa ein künftiger Knotentyp).
   * Sie werden nicht gezeigt, aber wieder geschrieben.
   */
  readonly unknownNodes: readonly unknown[];
  readonly unknownEdges: readonly unknown[];
}

export const EMPTY_CANVAS: CanvasDocument = {
  nodes: [],
  edges: [],
  extra: {},
  unknownNodes: [],
  unknownEdges: [],
};

/** Die Datei ist kein lesbares Canvas; dann darf nichts darüber gespeichert werden. */
export class CanvasFormatError extends Error {
  override readonly name = 'CanvasFormatError';
}

const SIDES: readonly string[] = ['top', 'right', 'bottom', 'left'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNode(value: unknown): value is CanvasNode {
  if (!isRecord(value) || typeof value['id'] !== 'string') return false;
  if (!['x', 'y', 'width', 'height'].every((key) => Number.isFinite(value[key]))) return false;
  switch (value['type']) {
    case 'text':
      return typeof value['text'] === 'string';
    case 'file':
      return typeof value['file'] === 'string';
    case 'link':
      return typeof value['url'] === 'string';
    case 'group':
      return true;
    default:
      return false;
  }
}

function isEdge(value: unknown): value is CanvasEdge {
  if (!isRecord(value)) return false;
  if (typeof value['id'] !== 'string') return false;
  if (typeof value['fromNode'] !== 'string' || typeof value['toNode'] !== 'string') return false;
  return ['fromSide', 'toSide'].every(
    (key) => value[key] === undefined || SIDES.includes(value[key] as string),
  );
}

function listOf(root: Record<string, unknown>, key: string): unknown[] {
  const value = root[key];
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new CanvasFormatError(t('canvas.notAList', { key }));
  return value;
}

/**
 * Liest den Text einer `.canvas`-Datei; eine leere Datei ist ein leeres Canvas.
 * @throws {CanvasFormatError} wenn der Text kein Canvas ist.
 */
export function parseCanvas(text: string): CanvasDocument {
  if (text.trim() === '') return EMPTY_CANVAS;
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new CanvasFormatError(t('canvas.invalidJson', { reason: detail }));
  }
  if (!isRecord(root)) throw new CanvasFormatError(t('canvas.notACanvas'));

  const nodes: CanvasNode[] = [];
  const unknownNodes: unknown[] = [];
  const ids = new Set<string>();
  for (const value of listOf(root, 'nodes')) {
    // Doppelte IDs ließen sich nicht auseinanderhalten; der zweite Knoten bleibt unangetastet.
    if (isNode(value) && !ids.has(value.id)) {
      ids.add(value.id);
      nodes.push(value);
    } else {
      unknownNodes.push(value);
    }
  }
  const edges: CanvasEdge[] = [];
  const unknownEdges: unknown[] = [];
  const edgeIds = new Set<string>();
  for (const value of listOf(root, 'edges')) {
    if (isEdge(value) && !edgeIds.has(value.id)) {
      edgeIds.add(value.id);
      edges.push(value);
    } else {
      unknownEdges.push(value);
    }
  }
  const { nodes: _nodes, edges: _edges, ...extra } = root;
  return { nodes, edges, extra, unknownNodes, unknownEdges };
}

/** Eine Liste mit einem Eintrag je Zeile: So bleiben Änderungen in Git lesbar. */
function formatList(items: readonly unknown[]): string {
  if (items.length === 0) return '[]';
  return `[\n${items.map((item) => `\t\t${JSON.stringify(item)}`).join(',\n')}\n\t]`;
}

export function serializeCanvas(document: CanvasDocument): string {
  const parts = [
    `\t"nodes": ${formatList([...document.nodes, ...document.unknownNodes])}`,
    `\t"edges": ${formatList([...document.edges, ...document.unknownEdges])}`,
    ...Object.entries(document.extra).map(
      ([key, value]) => `\t${JSON.stringify(key)}: ${JSON.stringify(value)}`,
    ),
  ];
  return `{\n${parts.join(',\n')}\n}\n`;
}
