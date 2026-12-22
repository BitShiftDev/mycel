import type { CanvasDocument, CanvasEdge, CanvasNode } from './canvas-data';

/** Ergebnis von {@link mergeCanvas}; bei einem Konflikt steht die eigene Fassung im Canvas. */
export interface CanvasMergeResult {
  readonly canvas: CanvasDocument;
  readonly conflict: boolean;
}

const isSame = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Drei-Wege-Abgleich eines Canvas nach Karten und Verbindungen statt nach Zeilen, damit immer
 * gültiges JSON entsteht. Hat jede Seite andere Karten geändert, gelten beide Änderungen. Haben
 * beide dieselbe Karte verschieden geändert, bleibt die eigene.
 */
export function mergeCanvas(
  base: CanvasDocument,
  mine: CanvasDocument,
  theirs: CanvasDocument,
): CanvasMergeResult {
  let conflict = false;

  /** Wert, der gilt; `undefined` heißt gelöscht. */
  const pick = <T>(from: T | undefined, own: T | undefined, other: T | undefined) => {
    if (isSame(own, other) || isSame(other, from)) return own;
    if (isSame(own, from)) return other;
    conflict = true;
    return own;
  };

  const mergeList = <T extends { readonly id: string }>(
    from: readonly T[],
    own: readonly T[],
    other: readonly T[],
  ): T[] => {
    const [baseById, ownById, otherById] = [from, own, other].map(
      (items) => new Map(items.map((item) => [item.id, item])),
    ) as [Map<string, T>, Map<string, T>, Map<string, T>];
    // Die Reihenfolge bestimmt, was oben liegt. Hat man sie selbst nicht geändert, gilt die andere.
    const ids = (items: readonly T[]) => items.map((item) => item.id);
    const order = isSame(ids(own), ids(from))
      ? [...ids(other), ...ids(own)]
      : [...ids(own), ...ids(other)];
    return [...new Set(order)].flatMap(
      (id) => pick(baseById.get(id), ownById.get(id), otherById.get(id)) ?? [],
    );
  };

  let nodes: CanvasNode[] = mergeList(base.nodes, mine.nodes, theirs.nodes);
  let edges: CanvasEdge[] = mergeList(base.edges, mine.edges, theirs.edges);

  // Eine Seite löscht eine Karte, die andere verbindet sie neu: Eigene Verbindungen behalten ihre
  // Karte, fremde entfallen. Beides ist ein Konflikt, denn etwas von der anderen Seite fehlt.
  const present = new Set(nodes.map((node) => node.id));
  const isLoose = (edge: CanvasEdge) => !present.has(edge.fromNode) || !present.has(edge.toNode);
  const ownEdges = new Set(mine.edges.map((edge) => edge.id));
  const before = new Set([...mine.edges, ...theirs.edges].filter(isLooseIn(mine, theirs)));
  for (const edge of edges.filter((item) => isLoose(item) && !before.has(item))) {
    conflict = true;
    if (ownEdges.has(edge.id)) {
      const missing = mine.nodes.filter(
        (node) => !present.has(node.id) && (node.id === edge.fromNode || node.id === edge.toNode),
      );
      for (const node of missing) present.add(node.id);
      nodes = [...nodes, ...missing];
    }
    if (isLoose(edge)) edges = edges.filter((item) => item !== edge);
  }

  const keys = new Set([...Object.keys(mine.extra), ...Object.keys(theirs.extra)]);
  const extra: Record<string, unknown> = {};
  for (const key of keys) {
    const value = pick(base.extra[key], mine.extra[key], theirs.extra[key]);
    if (value !== undefined) extra[key] = value;
  }
  const unknownNodes = pick(base.unknownNodes, mine.unknownNodes, theirs.unknownNodes) ?? [];
  const unknownEdges = pick(base.unknownEdges, mine.unknownEdges, theirs.unknownEdges) ?? [];
  return { canvas: { nodes, edges, extra, unknownNodes, unknownEdges }, conflict };
}

/** Verbindungen, die schon in ihrer eigenen Fassung ins Leere zeigen; sie bleiben unangetastet. */
function isLooseIn(...documents: readonly CanvasDocument[]): (edge: CanvasEdge) => boolean {
  return (edge) =>
    documents.some((document) => {
      if (!document.edges.includes(edge)) return false;
      const ids = new Set(document.nodes.map((node) => node.id));
      return !ids.has(edge.fromNode) || !ids.has(edge.toNode);
    });
}
