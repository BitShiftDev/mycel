import { buildMap, collectRelations, type MapOptions } from './map-content';

const all = () => true;
const options = (limit: MapOptions['limit'], changed: Record<string, number> = {}): MapOptions => ({
  limit,
  compare: (a, b) => a.localeCompare(b),
  changed: (path) => changed[path] ?? 0,
});
const onlyCenter = (count: number) => (_path: string, level: number) => (level === 0 ? count : 0);

describe('collectRelations', () => {
  it('trägt Links in beide Richtungen ein und zählt sie zusammen', () => {
    const relations = collectRelations({
      resolvedLinks: { 'A.md': { 'B.md': 2 }, 'B.md': { 'A.md': 1 } },
      lessons: [],
      isShown: all,
    });

    expect(relations.get('A.md')?.get('B.md')).toEqual({ path: 'B.md', kind: 'link', links: 3 });
    expect(relations.get('B.md')?.get('A.md')).toEqual({ path: 'A.md', kind: 'link', links: 3 });
  });

  it('verbindet Dateien desselben Termins, ein Link zählt mehr', () => {
    const relations = collectRelations({
      resolvedLinks: { 'M.md': { 'S.pdf': 1 } },
      lessons: [['M.md', 'S.pdf', 'Ü.pdf']],
      isShown: all,
    });

    expect(relations.get('S.pdf')?.get('M.md')?.kind).toBe('link');
    expect(relations.get('Ü.pdf')?.get('M.md')).toEqual({ path: 'M.md', kind: 'lesson', links: 0 });
  });

  it('lässt Links auf sich selbst und ausgeblendete Dateien weg', () => {
    const relations = collectRelations({
      resolvedLinks: { 'A.md': { 'A.md': 1, 'Bild.png': 1 }, 'Weg.md': { 'A.md': 1 } },
      lessons: [['A.md', 'Weg.md']],
      isShown: (path) => path === 'A.md',
    });

    expect(relations.size).toBe(0);
  });
});

describe('buildMap', () => {
  const relations = collectRelations({
    resolvedLinks: {
      'Mitte.md': { 'A.md': 1, 'B.md': 3, 'C.md': 1 },
      'A.md': { 'B.md': 1, 'Weit.md': 1 },
      'Weit.md': { 'Weiter.md': 1 },
    },
    lessons: [],
    isShown: all,
  });

  it('stellt die direkten Verbindungen um die Mitte und zählt, was fehlt', () => {
    const { nodes, crossings } = buildMap(relations, 'Mitte.md', options(onlyCenter(10)));

    expect(nodes.map(({ path, level, hidden }) => [path, level, hidden])).toEqual([
      ['Mitte.md', 0, 0],
      ['A.md', 1, 1],
      ['B.md', 1, 0],
      ['C.md', 1, 0],
    ]);
    expect(crossings).toEqual([{ from: 'A.md', to: 'B.md' }]);
  });

  it('nimmt die mit den meisten Links, bei Gleichstand die neuere', () => {
    const { nodes } = buildMap(
      relations,
      'Mitte.md',
      options(onlyCenter(2), { 'A.md': 1, 'C.md': 2 }),
    );

    expect(nodes.map(({ path }) => path)).toEqual(['Mitte.md', 'B.md', 'C.md']);
    expect(nodes[0]?.hidden).toBe(1);
  });

  it('geht einen Schritt weiter und zeigt jede Datei nur einmal', () => {
    const { nodes } = buildMap(
      relations,
      'Mitte.md',
      options((_path, level) => (level < 2 ? 10 : 0)),
    );

    expect(nodes.filter(({ level }) => level === 2)).toEqual([
      { path: 'Weit.md', level: 2, parent: 'A.md', kind: 'link', hidden: 1 },
    ]);
    expect(new Set(nodes.map(({ path }) => path)).size).toBe(nodes.length);
  });

  it('zeigt eine Datei ohne Verbindungen allein', () => {
    expect(buildMap(relations, 'Allein.md', options(onlyCenter(10))).nodes).toEqual([
      { path: 'Allein.md', level: 0, parent: null, kind: 'link', hidden: 0 },
    ]);
  });
});
