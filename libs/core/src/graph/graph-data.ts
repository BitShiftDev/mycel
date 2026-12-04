import type { LinkCounts } from '../metadata/metadata-cache';
import type { GraphOptions, LocalGraphOptions } from './graph-options';

/**
 * Knoten und Kanten der Graph-Ansicht (Bauplan 5, P4: Graph), als reine Funktionen über den
 * Link-Tabellen des Index. Layout und Zeichnen kennen nur Indizes in {@link GraphData.nodes}.
 */

export type GraphNodeKind = 'note' | 'attachment' | 'tag' | 'unresolved';

export interface GraphNode {
  /** Eindeutig im Graph: Pfad bei Dateien, `tag:#name` und `unresolved:linkpfad` sonst. */
  readonly id: string;
  readonly kind: GraphNodeKind;
  /** Beschriftung: Notizname ohne Endung, Dateiname, Tag mit Raute, Linkpfad. */
  readonly label: string;
  /** Wohin ein Klick führt: Pfad, Tag mit Raute oder Linkpfad. */
  readonly target: string;
  /** Anzahl der verbundenen Knoten; bestimmt die Größe. */
  readonly degree: number;
}

/** Gerichtete Kante als Indizes in {@link GraphData.nodes}. */
export interface GraphLink {
  readonly source: number;
  readonly target: number;
}

export interface GraphData {
  readonly nodes: readonly GraphNode[];
  readonly links: readonly GraphLink[];
}

export const EMPTY_GRAPH: GraphData = { nodes: [], links: [] };

export interface GraphFileInfo {
  readonly path: string;
  readonly extension: string;
  readonly basename: string;
  readonly name: string;
}

/** Was der Graph aus dem Vault braucht; in der App Vault und `MetadataCache`. */
export interface GraphSource {
  readonly files: readonly GraphFileInfo[];
  readonly resolvedLinks: LinkCounts;
  readonly unresolvedLinks: LinkCounts;
  /** Tags einer Notiz mit Raute, oder `null`. */
  tagsOf(path: string): readonly string[] | null;
}

export type GraphFilter = Pick<
  GraphOptions,
  'showTags' | 'showAttachments' | 'hideUnresolved' | 'showOrphans'
> & {
  /**
   * Pfade der Notizen, die zur Suchabfrage passen; `null` ohne Abfrage. Anhänge, Tags und fehlende
   * Notizen bleiben dann nur, wenn eine passende Notiz auf sie verweist.
   */
  readonly matches?: ReadonlySet<string> | null;
};

function isNote(file: GraphFileInfo): boolean {
  return file.extension.toLowerCase() === 'md';
}

function lastSegment(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/** Sammelt Knoten und Kanten und verhindert doppelte Kanten. */
class GraphBuilder {
  readonly nodes: { id: string; kind: GraphNodeKind; label: string; target: string }[] = [];
  readonly links: GraphLink[] = [];
  private readonly indexById = new Map<string, number>();
  private readonly linkKeys = new Set<number>();
  private readonly pairKeys = new Set<string>();

  indexOf(id: string): number | undefined {
    return this.indexById.get(id);
  }

  add(id: string, kind: GraphNodeKind, label: string, target: string): number {
    const known = this.indexById.get(id);
    if (known !== undefined) return known;
    const index = this.nodes.length;
    this.nodes.push({ id, kind, label, target });
    this.indexById.set(id, index);
    return index;
  }

  link(source: number, target: number): void {
    if (source === target) return;
    // Zahl als Schlüssel, solange sie exakt bleibt; darüber eine Zeichenkette.
    const n = this.nodes.length + 1;
    if (n * n < Number.MAX_SAFE_INTEGER) {
      const key = source * n + target;
      if (this.linkKeys.has(key)) return;
      this.linkKeys.add(key);
    } else {
      const key = `${source}>${target}`;
      if (this.pairKeys.has(key)) return;
      this.pairKeys.add(key);
    }
    this.links.push({ source, target });
  }
}

/** Zählt verbundene Knoten je Knoten; Hin- und Rücklink zählen einmal. */
function degrees(nodeCount: number, links: readonly GraphLink[]): number[] {
  const neighbours = Array.from({ length: nodeCount }, () => new Set<number>());
  for (const { source, target } of links) {
    neighbours[source]?.add(target);
    neighbours[target]?.add(source);
  }
  return neighbours.map((set) => set.size);
}

/** Behält nur die Knoten mit `keep[i]`, nummeriert Kanten um und zählt Grade neu. */
function finish(
  nodes: readonly { id: string; kind: GraphNodeKind; label: string; target: string }[],
  links: readonly GraphLink[],
  keep?: (index: number, degree: number) => boolean,
): GraphData {
  const degree = degrees(nodes.length, links);
  if (!keep) {
    return { nodes: nodes.map((node, i) => ({ ...node, degree: degree[i] ?? 0 })), links };
  }
  const remap = new Int32Array(nodes.length).fill(-1);
  const kept: { id: string; kind: GraphNodeKind; label: string; target: string }[] = [];
  nodes.forEach((node, i) => {
    if (!keep(i, degree[i] ?? 0)) return;
    remap[i] = kept.length;
    kept.push(node);
  });
  const keptLinks: GraphLink[] = [];
  for (const { source, target } of links) {
    const s = remap[source] ?? -1;
    const t = remap[target] ?? -1;
    if (s >= 0 && t >= 0) keptLinks.push({ source: s, target: t });
  }
  return finish(kept, keptLinks);
}

/**
 * Baut den Graph des ganzen Vaults: Notizen, auf Wunsch Anhänge, Tags und Links auf fehlende
 * Notizen. Kanten zeigen von der verweisenden Notiz zum Ziel bzw. zum Tag.
 */
export function buildGraph(source: GraphSource, filter: GraphFilter): GraphData {
  const builder = new GraphBuilder();
  const matches = filter.matches ?? null;
  const attachments = new Map<string, GraphFileInfo>();

  for (const file of source.files) {
    if (isNote(file)) {
      if (!matches || matches.has(file.path)) {
        builder.add(file.path, 'note', file.basename, file.path);
      }
    } else if (filter.showAttachments) {
      // Ohne Suche zählen alle Anhänge, mit Suche nur die, auf die eine Notiz verweist.
      if (matches) attachments.set(file.path, file);
      else builder.add(file.path, 'attachment', file.name, file.path);
    }
  }

  const noteCount = builder.nodes.length;
  for (let index = 0; index < noteCount; index++) {
    const note = builder.nodes[index];
    if (!note || note.kind !== 'note') continue;

    for (const targetPath of Object.keys(source.resolvedLinks[note.id] ?? {})) {
      let target = builder.indexOf(targetPath);
      const attachment = attachments.get(targetPath);
      if (target === undefined && attachment) {
        target = builder.add(attachment.path, 'attachment', attachment.name, attachment.path);
      }
      if (target !== undefined) builder.link(index, target);
    }

    if (!filter.hideUnresolved) {
      for (const linkpath of Object.keys(source.unresolvedLinks[note.id] ?? {})) {
        const target = builder.add(
          `unresolved:${linkpath}`,
          'unresolved',
          lastSegment(linkpath),
          linkpath,
        );
        builder.link(index, target);
      }
    }

    if (filter.showTags) {
      for (const tag of source.tagsOf(note.id) ?? []) {
        const normalized = tag.startsWith('#') ? tag : `#${tag}`;
        // Tags sind unabhängig von Groß- und Kleinschreibung; die erste Schreibweise gewinnt.
        const target = builder.add(
          `tag:${normalized.toLowerCase()}`,
          'tag',
          normalized,
          normalized,
        );
        builder.link(index, target);
      }
    }
  }

  if (filter.showOrphans) return finish(builder.nodes, builder.links);
  return finish(builder.nodes, builder.links, (_index, degree) => degree > 0);
}

export type LocalGraphFilter = Pick<
  LocalGraphOptions,
  'localJumps' | 'localBacklinks' | 'localForelinks' | 'localInterlinks'
>;

/**
 * Ausschnitt um einen Knoten (lokaler Graph): alle Knoten, die in höchstens `localJumps` Schritten
 * über ausgehende (`localForelinks`) oder eingehende Links (`localBacklinks`) erreichbar sind.
 * Ohne `localInterlinks` bleiben nur die Kanten, über die ein Knoten erreicht wurde, also von
 * einer Stufe zur nächsten; mit ihnen auch die Kanten zwischen den Nachbarn.
 *
 * Fehlt der Mittelpunkt im Graph (etwa durch die Suche), ist das Ergebnis leer.
 */
export function localGraph(
  data: GraphData,
  centerId: string,
  filter: LocalGraphFilter,
): GraphData & { readonly center: number } {
  const center = data.nodes.findIndex((node) => node.id === centerId);
  if (center < 0) return { ...EMPTY_GRAPH, center: -1 };

  const outgoing = data.nodes.map((): number[] => []);
  const incoming = data.nodes.map((): number[] => []);
  for (const { source, target } of data.links) {
    outgoing[source]?.push(target);
    incoming[target]?.push(source);
  }

  const level = new Int32Array(data.nodes.length).fill(-1);
  level[center] = 0;
  let frontier = [center];
  for (let step = 1; step <= filter.localJumps && frontier.length > 0; step++) {
    const next: number[] = [];
    for (const index of frontier) {
      const neighbours = [
        ...(filter.localForelinks ? (outgoing[index] ?? []) : []),
        ...(filter.localBacklinks ? (incoming[index] ?? []) : []),
      ];
      for (const neighbour of neighbours) {
        if (level[neighbour] !== -1) continue;
        level[neighbour] = step;
        next.push(neighbour);
      }
    }
    frontier = next;
  }

  const links = data.links.filter(({ source, target }) => {
    const s = level[source] ?? -1;
    const t = level[target] ?? -1;
    if (s < 0 || t < 0) return false;
    if (filter.localInterlinks) return true;
    // Von Stufe k nach k+1: ausgehender Link der Quelle bzw. eingehender des Ziels.
    if (t === s + 1) return filter.localForelinks;
    if (s === t + 1) return filter.localBacklinks;
    return false;
  });

  const result = finish(data.nodes, links, (index) => (level[index] ?? -1) >= 0);
  return { ...result, center: result.nodes.findIndex((node) => node.id === centerId) };
}

/**
 * Index der Farbgruppe je Knoten oder −1: die erste Gruppe, deren Treffer den Pfad der Datei
 * enthalten. Tags und fehlende Notizen haben keine Gruppe.
 */
export function colorGroupIndices(
  nodes: readonly GraphNode[],
  groups: readonly (ReadonlySet<string> | null)[],
): Int16Array {
  const result = new Int16Array(nodes.length).fill(-1);
  nodes.forEach((node, index) => {
    if (node.kind !== 'note' && node.kind !== 'attachment') return;
    const group = groups.findIndex((matches) => matches?.has(node.target) ?? false);
    result[index] = group;
  });
  return result;
}

/**
 * Gleiche Knoten-IDs und Kanten in gleicher Reihenfolge? Dann passen die Positionen des Layouts
 * weiter, und der Graph muss nicht neu an den Worker; nur Beschriftungen können sich ändern.
 */
export function sameGraphStructure(a: GraphData, b: GraphData): boolean {
  if (a === b) return true;
  if (a.nodes.length !== b.nodes.length || a.links.length !== b.links.length) return false;
  for (let i = 0; i < a.nodes.length; i++) if (a.nodes[i]?.id !== b.nodes[i]?.id) return false;
  for (let i = 0; i < a.links.length; i++) {
    const x = a.links[i];
    const y = b.links[i];
    if (x?.source !== y?.source || x?.target !== y?.target) return false;
  }
  return true;
}
