import type { GraphData } from '@mycel/core/graph';
import {
  labelAlpha,
  labelledNodes,
  neighboursOf,
  nodeAt,
  nodeColor,
  nodeRadius,
  particleColor,
  type GraphFrame,
  type GraphPalette,
} from './graph-scene';

const color = (rgb: number) => ({ rgb, alpha: 1 });
const palette: GraphPalette = {
  node: color(1),
  focused: color(2),
  tag: color(3),
  attachment: color(4),
  unresolved: color(5),
  line: color(6),
  highlightFill: color(7),
  highlightLine: color(8),
  arrow: color(9),
  text: color(10),
};

const node = (id: string, degree: number) => ({
  id,
  kind: 'note' as const,
  label: id,
  target: id,
  degree,
});
const data: GraphData = {
  nodes: [node('a', 2), node('b', 1), node('c', 1), node('fern', 0)],
  links: [
    { source: 0, target: 1 },
    { source: 2, target: 0 },
  ],
};
const positions = new Float32Array([0, 0, 30, 0, -30, 0, 1000, 1000]);

function frame(overrides: Partial<GraphFrame>): GraphFrame {
  return {
    data,
    positions,
    camera: { x: 0, y: 0, scale: 2 },
    viewport: { width: 400, height: 300 },
    palette,
    display: {
      showArrow: false,
      textFadeMultiplier: 0,
      nodeSizeMultiplier: 1,
      lineSizeMultiplier: 1,
    },
    groups: new Int16Array([-1, -1, -1, -1]),
    groupColors: [],
    hovered: -1,
    focused: -1,
    fontFamily: 'sans-serif',
    ...overrides,
  };
}

describe('Graph-Szene', () => {
  it('macht Knoten mit mehr Verbindungen größer', () => {
    expect(nodeRadius(0, 1)).toBe(3);
    expect(nodeRadius(4, 1)).toBe(6);
    expect(nodeRadius(4, 2)).toBe(12);
  });

  it('findet den nächsten Knoten unter dem Zeiger, mit Mindestfläche', () => {
    expect(nodeAt(data, positions, 28, 1, 1, 0)).toBe(1);
    expect(nodeAt(data, positions, 15, 0, 1, 0)).toBe(-1);
    expect(nodeAt(data, positions, 15, 0, 1, 20)).toBe(0);
  });

  it('färbt nach Fokus, Gruppe und Art', () => {
    const groups = [{ rgb: 42, a: 0.5 }];
    expect(nodeColor('note', 0, true, palette, groups)).toBe(palette.focused);
    expect(nodeColor('note', 0, false, palette, groups)).toEqual({ rgb: 42, alpha: 0.5 });
    expect(nodeColor('tag', -1, false, palette, groups)).toBe(palette.tag);
    expect(nodeColor('unresolved', -1, false, palette, groups)).toBe(palette.unresolved);
  });

  it('blendet Namen erst ab einer Zoomstufe ein, je nach Regler früher oder später', () => {
    expect(labelAlpha(0.5, 0)).toBe(0);
    expect(labelAlpha(2, 0)).toBe(1);
    expect(labelAlpha(0.5, -3)).toBe(1);
    expect(labelAlpha(2, 3)).toBe(0);
  });

  it('beschriftet Sichtbares nach Verbindungen, Hervorgehobenes immer zuerst', () => {
    const neighbours = neighboursOf(data);
    expect(neighbours).toEqual([[1, 2], [0], [0], []]);
    expect(labelledNodes(frame({}), neighbours, 10)).toEqual([0, 1, 2]);
    expect(labelledNodes(frame({}), neighbours, 1)).toEqual([0]);
    const zoomedOut = frame({ camera: { x: 0, y: 0, scale: 0.1 }, hovered: 1, focused: 3 });
    expect(labelledNodes(zoomedOut, neighbours, 1)).toEqual([3, 1, 0]);
  });

  it('gibt PixiJS Farben in BGR mit Deckkraft im obersten Byte', () => {
    expect(particleColor({ rgb: 0x112233, alpha: 1 })).toBe(0xff332211);
    expect(particleColor({ rgb: 0x112233, alpha: 1 }, 0)).toBe(0x00332211);
  });
});
