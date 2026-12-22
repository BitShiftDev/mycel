import type { LinkCounts } from '@mycel/core';

/** Wie zwei Dateien zusammenhängen: ein Link, oder beide gehören zum selben Termin. */
export type RelationKind = 'link' | 'lesson';

export interface Relation {
  readonly path: string;
  readonly kind: RelationKind;
  /** Zahl der Links in beide Richtungen; 0, wenn nur der Termin verbindet. */
  readonly links: number;
}

/** Verbindungen je Datei, in beide Richtungen eingetragen. */
export type Relations = ReadonlyMap<string, ReadonlyMap<string, Relation>>;

export interface RelationSource {
  readonly resolvedLinks: LinkCounts;
  /** Dateien, die zum selben Termin gehören, je Termin eine Liste. */
  readonly lessons: readonly (readonly string[])[];
  /** Ob eine Datei auf der Karte stehen darf. */
  readonly isShown: (path: string) => boolean;
}

/** Trägt Links und gemeinsame Termine zusammen. Ein Link zählt mehr als ein Termin. */
export function collectRelations({ resolvedLinks, lessons, isShown }: RelationSource): Relations {
  const relations = new Map<string, Map<string, Relation>>();
  const connect = (from: string, to: string, kind: RelationKind, links: number) => {
    const known = relations.get(from) ?? new Map<string, Relation>();
    relations.set(from, known);
    const before = known.get(to);
    known.set(to, {
      path: to,
      kind: before?.kind === 'link' ? 'link' : kind,
      links: (before?.links ?? 0) + links,
    });
  };
  for (const [source, targets] of Object.entries(resolvedLinks)) {
    if (!isShown(source)) continue;
    for (const [target, count] of Object.entries(targets)) {
      if (target === source || !isShown(target)) continue;
      connect(source, target, 'link', count);
      connect(target, source, 'link', count);
    }
  }
  for (const lesson of lessons) {
    const files = lesson.filter(isShown);
    for (const from of files) {
      for (const to of files) if (from !== to) connect(from, to, 'lesson', 0);
    }
  }
  return relations;
}

export interface MapNode {
  readonly path: string;
  /** Schritte bis zur Mitte. */
  readonly level: number;
  /** Datei, über die dieser Knoten auf die Karte kam; `null` in der Mitte. */
  readonly parent: string | null;
  /** Wie er mit {@link parent} zusammenhängt. */
  readonly kind: RelationKind;
  /** Verbundene Dateien, die (noch) nicht auf der Karte stehen. */
  readonly hidden: number;
}

/** Zwei Knoten, die auch untereinander verbunden sind. */
export interface MapCrossing {
  readonly from: string;
  readonly to: string;
}

export interface MapData {
  /** Die Mitte zuerst, danach Schritt für Schritt nach außen. */
  readonly nodes: readonly MapNode[];
  readonly crossings: readonly MapCrossing[];
}

export interface MapOptions {
  /** Wie viele Verbindungen eines Knotens höchstens erscheinen. */
  readonly limit: (path: string, level: number) => number;
  /** Reihenfolge der Knoten mit gleicher Herkunft auf der Karte. */
  readonly compare: (a: string, b: string) => number;
  /** Letzte Änderung; bei gleich vielen Links gewinnt die neuere Datei. */
  readonly changed: (path: string) => number;
}

/**
 * Die Umgebung einer Datei: ihre Verbindungen und, wo `limit` es zulässt, deren Verbindungen. Jede
 * Datei steht einmal da, so nah an der Mitte wie möglich. Passen nicht alle, kommen die mit den
 * meisten Links.
 */
export function buildMap(relations: Relations, center: string, options: MapOptions): MapData {
  const placed = new Map<string, Omit<MapNode, 'hidden'>>([
    [center, { path: center, level: 0, parent: null, kind: 'link' }],
  ]);
  // Eine `Map` liefert beim Durchlaufen auch, was währenddessen hinzukommt: So geht es in die Breite.
  for (const { path, level } of placed.values()) {
    const fresh = [...(relations.get(path)?.values() ?? [])].filter(
      (relation) => !placed.has(relation.path),
    );
    fresh
      .sort((a, b) => b.links - a.links || options.changed(b.path) - options.changed(a.path))
      .slice(0, options.limit(path, level))
      .sort((a, b) => options.compare(a.path, b.path))
      .forEach(({ path: next, kind }) =>
        placed.set(next, { path: next, level: level + 1, parent: path, kind }),
      );
  }

  const crossings: MapCrossing[] = [];
  const nodes = [...placed.values()].map((node): MapNode => {
    let hidden = 0;
    for (const { path } of relations.get(node.path)?.values() ?? []) {
      const other = placed.get(path);
      if (!other) hidden += 1;
      else if (other.parent !== node.path && node.parent !== path && node.path < path) {
        crossings.push({ from: node.path, to: path });
      }
    }
    return { ...node, hidden };
  });
  return { nodes, crossings };
}
