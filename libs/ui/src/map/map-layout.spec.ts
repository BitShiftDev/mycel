import type { MapNode } from './map-content';
import { breakable, layoutMap, layoutMiniMap, threadPath } from './map-layout';

const node = (path: string, parent: string | null, level: number, hidden = 0): MapNode => ({
  path,
  parent,
  level,
  hidden,
  kind: 'link',
});
const around = (count: number) => [
  node('Mitte', null, 0),
  ...Array.from({ length: count }, (_, index) => node(`N${index}`, 'Mitte', 1)),
];

describe('layoutMap', () => {
  const size = { width: 1000, height: 700 };

  it('setzt die Mitte in die Mitte und verteilt den Rest auf beide Seiten', () => {
    const { nodes, width, height } = layoutMap(around(8), size);

    expect({ width, height }).toEqual(size);
    expect(nodes[0]).toMatchObject({ x: 500, y: 350, side: 'center' });
    expect(nodes.filter(({ side }) => side === 'right')).toHaveLength(4);
    expect(nodes.filter(({ side }) => side === 'left')).toHaveLength(4);
    expect(nodes.filter(({ side }) => side === 'left').every(({ x }) => x < 500)).toBe(true);
  });

  it('stellt auf einem Handy alles rechts neben die Mitte', () => {
    const { nodes, width } = layoutMap(around(8), { width: 360, height: 600 });

    expect(width).toBe(360);
    expect(nodes.filter(({ side }) => side === 'right')).toHaveLength(8);
    for (const { x, labelWidth, side } of nodes) {
      expect(side === 'center' ? x - labelWidth / 2 : x).toBeGreaterThan(0);
      expect(side === 'center' ? x : x + labelWidth).toBeLessThan(360);
    }
  });

  it.each([1, 5, 24, 60])('gibt bei %i Verbindungen jedem Namen eine eigene Zeile', (count) => {
    const { nodes, height, row } = layoutMap(around(count), size);

    for (const side of ['left', 'right']) {
      const rows = nodes
        .filter((placed) => placed.side === side)
        .map(({ y }) => y)
        .sort((a, b) => a - b);
      rows.slice(1).forEach((y, index) => expect(y - rows[index]!).toBeGreaterThanOrEqual(row - 1));
      for (const y of rows) {
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(height);
      }
    }
  });

  it('bleibt mit zwei Ebenen in der Ansicht und wird erst breiter, wenn es zu eng wird', () => {
    const nodes = [
      ...around(4),
      node('Weit 1', 'N0', 2),
      node('Weit 2', 'N0', 2),
      node('Weit 3', 'N3', 2),
    ];
    const roomy = layoutMap(nodes, { width: 840, height: 700 });
    const narrow = layoutMap(nodes, { width: 400, height: 700 });

    expect(roomy.width).toBe(840);
    expect(narrow.width).toBeGreaterThan(400);
    for (const { width, nodes: placed } of [roomy, narrow]) {
      for (const { x, side, labelWidth } of placed) {
        if (side === 'right') expect(x + labelWidth).toBeLessThanOrEqual(width);
        if (side === 'left') expect(x - labelWidth).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('stellt die nächste Ebene neben ihren Knoten', () => {
    const { nodes } = layoutMap(
      [...around(2), node('Oben', 'N0', 2), node('Unten', 'N0', 2)],
      size,
    );
    const at = (path: string) => nodes.find((placed) => placed.node.path === path)!;

    expect((at('Oben').y + at('Unten').y) / 2).toBeCloseTo(at('N0').y);
    expect(Math.abs(at('Oben').x - 500)).toBeGreaterThan(Math.abs(at('N0').x - 500));
  });

  it('ordnet dieselbe Umgebung immer gleich an, und ohne Mitte ist nichts da', () => {
    expect(layoutMap(around(7), size)).toEqual(layoutMap(around(7), size));
    expect(layoutMap([], size).nodes).toEqual([]);
  });
});

describe('layoutMiniMap', () => {
  it.each([1, 2, 6])('hält %i Namen in der Fläche', (count) => {
    const size = { width: 260, height: 190 };
    for (const { x, y, labelWidth } of layoutMiniMap(around(count), size).nodes) {
      expect(x - labelWidth / 2).toBeGreaterThanOrEqual(-0.001);
      expect(x + labelWidth / 2).toBeLessThanOrEqual(260.001);
      expect(y).toBeGreaterThan(8);
      expect(y).toBeLessThan(160);
    }
  });
});

it('threadPath verbindet zwei Punkte, breakable erlaubt Umbrüche nach Unterstrichen', () => {
  expect(threadPath({ x: 0, y: 0 }, { x: 100, y: 50 })).toBe('M0 0 C55 0 55 50 100 50');
  expect(breakable('Skript_01')).toBe('Skript_\u200b01');
});
