import { describe, expect, it } from 'vitest';
import {
  buildGraph,
  colorGroupIndices,
  localGraph,
  sameGraphStructure,
  type GraphData,
  type GraphSource,
} from './graph-data';

function file(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return {
    path,
    name,
    extension: dot > 0 ? name.slice(dot + 1) : '',
    basename: dot > 0 ? name.slice(0, dot) : name,
  };
}

const source: GraphSource = {
  files: ['A.md', 'B.md', 'Ordner/C.md', 'Allein.md', 'bild.png', 'unbenutzt.pdf'].map(file),
  resolvedLinks: {
    'A.md': { 'B.md': 2, 'bild.png': 1 },
    'B.md': { 'A.md': 1, 'Ordner/C.md': 1 },
    'Ordner/C.md': {},
  },
  unresolvedLinks: { 'A.md': { 'Ordner/Fehlt': 1 }, 'B.md': { 'Ordner/Fehlt': 1 } },
  tagsOf: (path) => ({ 'A.md': ['#Projekt'], 'Ordner/C.md': ['#projekt', 'idee'] })[path] ?? null,
};

const none = { showTags: false, showAttachments: false, hideUnresolved: false, showOrphans: true };

/** Kanten als lesbare Paare von IDs. */
function edges(data: GraphData): string[] {
  return data.links.map(({ source: s, target: t }) => `${data.nodes[s]?.id}>${data.nodes[t]?.id}`);
}

describe('buildGraph', () => {
  it('verbindet Notizen und fehlende Ziele, je Richtung eine Kante', () => {
    const graph = buildGraph(source, none);
    expect(graph.nodes.map((node) => [node.id, node.kind, node.label, node.degree])).toEqual([
      ['A.md', 'note', 'A', 2],
      ['B.md', 'note', 'B', 3],
      ['Ordner/C.md', 'note', 'C', 1],
      ['Allein.md', 'note', 'Allein', 0],
      ['unresolved:Ordner/Fehlt', 'unresolved', 'Fehlt', 2],
    ]);
    expect(edges(graph)).toEqual([
      'A.md>B.md',
      'A.md>unresolved:Ordner/Fehlt',
      'B.md>A.md',
      'B.md>Ordner/C.md',
      'B.md>unresolved:Ordner/Fehlt',
    ]);
    expect(graph.nodes[4]?.target).toBe('Ordner/Fehlt');
  });

  it('nimmt auf Wunsch Anhänge und Tags auf, Tags ohne Rücksicht auf Schreibweise', () => {
    const graph = buildGraph(source, { ...none, showTags: true, showAttachments: true });
    const ids = graph.nodes.map((node) => node.id);
    expect(ids).toContain('bild.png');
    expect(ids).toContain('unbenutzt.pdf');
    expect(
      graph.nodes.filter((node) => node.kind === 'tag').map((n) => [n.label, n.degree]),
    ).toEqual([
      ['#Projekt', 2],
      ['#idee', 1],
    ]);
    expect(edges(graph)).toContain('Ordner/C.md>tag:#projekt');
    expect(edges(graph)).toContain('A.md>bild.png');
  });

  it('blendet fehlende Ziele und Notizen ohne Links aus', () => {
    const graph = buildGraph(source, {
      ...none,
      hideUnresolved: true,
      showOrphans: false,
      showAttachments: true,
    });
    expect(graph.nodes.map((node) => node.id)).toEqual(['A.md', 'B.md', 'Ordner/C.md', 'bild.png']);
    expect(edges(graph)).toEqual(['A.md>B.md', 'A.md>bild.png', 'B.md>A.md', 'B.md>Ordner/C.md']);
  });

  it('behält bei einer Suche nur passende Notizen und deren Ziele', () => {
    const graph = buildGraph(source, {
      ...none,
      showTags: true,
      showAttachments: true,
      matches: new Set(['A.md']),
    });
    expect(graph.nodes.map((node) => node.id)).toEqual([
      'A.md',
      'bild.png',
      'unresolved:Ordner/Fehlt',
      'tag:#projekt',
    ]);
  });
});

describe('localGraph', () => {
  const graph = buildGraph(source, { ...none, hideUnresolved: true });
  const all = { localJumps: 1, localBacklinks: true, localForelinks: true, localInterlinks: false };

  it('nimmt Nachbarn in beide Richtungen bis zur gewählten Tiefe', () => {
    const one = localGraph(graph, 'Ordner/C.md', all);
    expect(one.nodes.map((node) => node.id)).toEqual(['B.md', 'Ordner/C.md']);
    expect(one.center).toBe(1);

    const two = localGraph(graph, 'Ordner/C.md', { ...all, localJumps: 2 });
    expect(two.nodes.map((node) => node.id)).toEqual(['A.md', 'B.md', 'Ordner/C.md']);
    // Ohne Nachbar-Links nur die Kanten von Stufe zu Stufe, beide Richtungen zwischen A und B.
    expect(edges(two)).toEqual(['A.md>B.md', 'B.md>A.md', 'B.md>Ordner/C.md']);
  });

  it('folgt nur den gewählten Richtungen', () => {
    const forward = localGraph(graph, 'Ordner/C.md', { ...all, localBacklinks: false });
    expect(forward.nodes.map((node) => node.id)).toEqual(['Ordner/C.md']);
    const back = localGraph(graph, 'A.md', { ...all, localForelinks: false, localJumps: 2 });
    expect(back.nodes.map((node) => node.id)).toEqual(['A.md', 'B.md']);
    expect(edges(back)).toEqual(['B.md>A.md']);
  });

  it('zeigt mit localInterlinks auch Links zwischen Nachbarn', () => {
    const triangle: GraphSource = {
      ...source,
      resolvedLinks: { 'A.md': { 'B.md': 1, 'Ordner/C.md': 1 }, 'B.md': { 'Ordner/C.md': 1 } },
      unresolvedLinks: {},
    };
    const data = buildGraph(triangle, none);
    expect(edges(localGraph(data, 'A.md', all))).toEqual(['A.md>B.md', 'A.md>Ordner/C.md']);
    expect(edges(localGraph(data, 'A.md', { ...all, localInterlinks: true }))).toEqual([
      'A.md>B.md',
      'A.md>Ordner/C.md',
      'B.md>Ordner/C.md',
    ]);
  });

  it('ist leer, wenn der Mittelpunkt fehlt', () => {
    expect(localGraph(graph, 'Fehlt.md', all)).toEqual({ nodes: [], links: [], center: -1 });
  });
});

describe('colorGroupIndices', () => {
  it('gibt nur Dateien die erste passende Gruppe', () => {
    const graph = buildGraph(source, { ...none, showTags: true });
    const groups = colorGroupIndices(graph.nodes, [
      null,
      new Set(['B.md']),
      new Set(['A.md', 'B.md']),
    ]);
    const byId = Object.fromEntries(graph.nodes.map((node, i) => [node.id, groups[i]]));
    expect(byId).toMatchObject({ 'A.md': 2, 'B.md': 1, 'Allein.md': -1, 'tag:#projekt': -1 });
  });
});

describe('sameGraphStructure', () => {
  it('vergleicht IDs und Kanten, nicht Beschriftungen', () => {
    const graph = buildGraph(source, none);
    const renamed = { ...graph, nodes: graph.nodes.map((node) => ({ ...node, label: 'x' })) };
    expect(sameGraphStructure(graph, renamed)).toBe(true);
    expect(sameGraphStructure(graph, buildGraph(source, { ...none, hideUnresolved: true }))).toBe(
      false,
    );
    expect(sameGraphStructure(graph, { ...graph, links: [...graph.links].reverse() })).toBe(false);
  });
});
