/**
 * Änderungen an einem Canvas als reine Funktionen (Bauplan 5, P4). Jede liefert ein neues
 * Dokument oder, wenn sich nichts ändert, dasselbe Objekt; darauf bauen Rückgängig und Speichern.
 */
import type {
  CanvasColorValue,
  CanvasDocument,
  CanvasEdge,
  CanvasNode,
  CanvasSide,
} from './canvas-data';
import { boundingBox, containsRect, type CanvasPoint, type CanvasRect } from './canvas-geometry';

/** Abstand, den eine neue Gruppe um ihren Inhalt lässt. */
export const GROUP_PADDING = 20;

/** Zufällige ID aus 16 Hex-Zeichen. */
export function createCanvasId(): string {
  let id = '';
  while (id.length < 16) id += Math.floor(Math.random() * 16).toString(16);
  return id;
}

/** Ein Ausschnitt eines Canvas, etwa für die Zwischenablage. */
export interface CanvasFragment {
  readonly nodes: readonly CanvasNode[];
  readonly edges: readonly CanvasEdge[];
}

function withNodes(
  document: CanvasDocument,
  change: (node: CanvasNode) => CanvasNode,
): CanvasDocument {
  let changed = false;
  const nodes = document.nodes.map((node) => {
    const next = change(node);
    if (next !== node) changed = true;
    return next;
  });
  return changed ? { ...document, nodes } : document;
}

/** Setzt Schlüssel eines Objekts; `undefined` entfernt den Schlüssel. */
function patched<T extends object>(target: T, patch: Readonly<Record<string, unknown>>): T {
  const next = { ...target } as Record<string, unknown>;
  let changed = false;
  for (const [key, value] of Object.entries(patch)) {
    if (next[key] === value) continue;
    changed = true;
    if (value === undefined) delete next[key];
    else next[key] = value;
  }
  return changed ? (next as T) : target;
}

export function addNode(document: CanvasDocument, node: CanvasNode): CanvasDocument {
  // Gruppen liegen unter allem, sonst verdecken sie ihren Inhalt.
  const nodes = node.type === 'group' ? [node, ...document.nodes] : [...document.nodes, node];
  return { ...document, nodes };
}

export function updateNode(
  document: CanvasDocument,
  id: string,
  patch: Readonly<Record<string, unknown>>,
): CanvasDocument {
  return withNodes(document, (node) => (node.id === id ? patched(node, patch) : node));
}

export function updateEdge(
  document: CanvasDocument,
  id: string,
  patch: Readonly<Record<string, unknown>>,
): CanvasDocument {
  let changed = false;
  const edges = document.edges.map((edge) => {
    if (edge.id !== id) return edge;
    const next = patched(edge, patch);
    changed = next !== edge;
    return next;
  });
  return changed ? { ...document, edges } : document;
}

export function moveNodes(
  document: CanvasDocument,
  ids: ReadonlySet<string>,
  dx: number,
  dy: number,
): CanvasDocument {
  if (dx === 0 && dy === 0) return document;
  return withNodes(document, (node) =>
    ids.has(node.id) ? { ...node, x: node.x + dx, y: node.y + dy } : node,
  );
}

/** Entfernt Knoten und Kanten mit diesen IDs, dazu alle Kanten an entfernten Knoten. */
export function removeElements(document: CanvasDocument, ids: ReadonlySet<string>): CanvasDocument {
  const nodes = document.nodes.filter((node) => !ids.has(node.id));
  const removed = new Set(document.nodes.filter((node) => ids.has(node.id)).map((node) => node.id));
  const edges = document.edges.filter(
    (edge) => !ids.has(edge.id) && !removed.has(edge.fromNode) && !removed.has(edge.toNode),
  );
  if (nodes.length === document.nodes.length && edges.length === document.edges.length) {
    return document;
  }
  return { ...document, nodes, edges };
}

/** Setzt oder entfernt (`undefined`) die Farbe von Knoten und Kanten. */
export function setColor(
  document: CanvasDocument,
  ids: ReadonlySet<string>,
  color: CanvasColorValue | undefined,
): CanvasDocument {
  let changed = false;
  const apply = <T extends CanvasNode | CanvasEdge>(item: T): T => {
    if (!ids.has(item.id)) return item;
    const next = patched(item, { color });
    if (next !== item) changed = true;
    return next;
  };
  const nodes = document.nodes.map(apply);
  const edges = document.edges.map(apply);
  return changed ? { ...document, nodes, edges } : document;
}

/**
 * Verbindet zwei Knoten. Eine Verbindung eines Knotens mit sich selbst oder eine, die es mit
 * denselben Seiten schon gibt, entsteht nicht.
 */
export function connectNodes(
  document: CanvasDocument,
  from: { readonly node: string; readonly side: CanvasSide },
  to: { readonly node: string; readonly side: CanvasSide },
  id = createCanvasId(),
): CanvasDocument {
  if (from.node === to.node) return document;
  const exists = document.edges.some(
    (edge) =>
      edge.fromNode === from.node &&
      edge.toNode === to.node &&
      edge.fromSide === from.side &&
      edge.toSide === to.side,
  );
  if (exists) return document;
  const edge: CanvasEdge = {
    id,
    fromNode: from.node,
    fromSide: from.side,
    toNode: to.node,
    toSide: to.side,
  };
  return { ...document, edges: [...document.edges, edge] };
}

/** Die IDs samt dem Inhalt aller darin genannten Gruppen (was ganz in ihrem Rahmen liegt). */
export function withGroupMembers(document: CanvasDocument, ids: ReadonlySet<string>): Set<string> {
  const result = new Set(ids);
  for (const group of document.nodes) {
    if (group.type !== 'group' || !ids.has(group.id)) continue;
    for (const node of document.nodes) if (containsRect(group, node)) result.add(node.id);
  }
  return result;
}

/** Legt eine Gruppe um die Knoten; ohne passende Knoten bleibt das Dokument gleich. */
export function groupNodes(
  document: CanvasDocument,
  ids: ReadonlySet<string>,
  id = createCanvasId(),
): CanvasDocument {
  const box = boundingBox(document.nodes.filter((node) => ids.has(node.id)));
  if (!box) return document;
  return addNode(document, {
    id,
    type: 'group',
    x: box.x - GROUP_PADDING,
    y: box.y - GROUP_PADDING,
    width: box.width + 2 * GROUP_PADDING,
    height: box.height + 2 * GROUP_PADDING,
  });
}

/** Hebt Knoten über alle anderen; Gruppen bleiben unten. */
export function bringToFront(document: CanvasDocument, ids: ReadonlySet<string>): CanvasDocument {
  const raised = document.nodes.filter((node) => ids.has(node.id) && node.type !== 'group');
  if (raised.length === 0) return document;
  const rest = document.nodes.filter((node) => !raised.includes(node));
  const nodes = [...rest, ...raised];
  return nodes.every((node, index) => node === document.nodes[index])
    ? document
    : { ...document, nodes };
}

/** Die Knoten mit diesen IDs (samt Gruppeninhalt) und die Kanten zwischen ihnen. */
export function extractFragment(
  document: CanvasDocument,
  ids: ReadonlySet<string>,
): CanvasFragment {
  const all = withGroupMembers(document, ids);
  return {
    nodes: document.nodes.filter((node) => all.has(node.id)),
    edges: document.edges.filter((edge) => all.has(edge.fromNode) && all.has(edge.toNode)),
  };
}

/**
 * Fügt einen Ausschnitt mit neuen IDs ein. `at` ist die neue linke obere Ecke des Ausschnitts,
 * `offset` verschiebt ihn gegenüber dem Original.
 */
export function insertFragment(
  document: CanvasDocument,
  fragment: CanvasFragment,
  place: { readonly at: CanvasPoint } | { readonly offset: CanvasPoint },
): { readonly document: CanvasDocument; readonly ids: ReadonlySet<string> } {
  const box: CanvasRect | null = boundingBox(fragment.nodes);
  if (!box) return { document, ids: new Set() };
  const dx = 'at' in place ? Math.round(place.at.x - box.x) : place.offset.x;
  const dy = 'at' in place ? Math.round(place.at.y - box.y) : place.offset.y;
  const renamed = new Map(fragment.nodes.map((node) => [node.id, createCanvasId()]));
  const nodes: CanvasNode[] = fragment.nodes.map((node) => ({
    ...node,
    id: renamed.get(node.id) ?? node.id,
    x: node.x + dx,
    y: node.y + dy,
  }));
  const edges = fragment.edges.flatMap((edge): CanvasEdge[] => {
    const fromNode = renamed.get(edge.fromNode);
    const toNode = renamed.get(edge.toNode);
    return fromNode && toNode ? [{ ...edge, id: createCanvasId(), fromNode, toNode }] : [];
  });
  const groups = nodes.filter((node) => node.type === 'group');
  const others = nodes.filter((node) => node.type !== 'group');
  return {
    document: {
      ...document,
      nodes: [...groups, ...document.nodes, ...others],
      edges: [...document.edges, ...edges],
    },
    ids: new Set(renamed.values()),
  };
}

/** Zieht umbenannte Dateien in Dateikarten und Gruppenbildern nach (alter Pfad → neuer Pfad). */
export function renameCanvasFiles(
  document: CanvasDocument,
  renames: ReadonlyMap<string, string>,
): CanvasDocument {
  return withNodes(document, (node) => {
    if (node.type === 'file') {
      const path = renames.get(node.file);
      return path === undefined ? node : { ...node, file: path };
    }
    if (node.type === 'group' && node.background !== undefined) {
      const path = renames.get(node.background);
      return path === undefined ? node : { ...node, background: path };
    }
    return node;
  });
}
