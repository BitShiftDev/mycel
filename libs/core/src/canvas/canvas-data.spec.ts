import { describe, expect, it } from 'vitest';
import { CanvasFormatError, EMPTY_CANVAS, parseCanvas, serializeCanvas } from './canvas-data';

const SAMPLE = JSON.stringify({
  nodes: [
    { id: 'a', type: 'text', text: 'Hallo', x: 0, y: 0, width: 200, height: 100, plugin: 7 },
    {
      id: 'b',
      type: 'file',
      file: 'Notiz.md',
      subpath: '#Teil',
      x: 300,
      y: 0,
      width: 200,
      height: 100,
    },
    { id: 'c', type: 'hologram', x: 0, y: 0, width: 1, height: 1 },
  ],
  edges: [
    { id: 'e', fromNode: 'a', toNode: 'b', fromSide: 'right', toSide: 'left', label: 'führt zu' },
    { id: 'f', fromNode: 'a' },
  ],
  metadata: { version: '1.0' },
});

describe('parseCanvas', () => {
  it('liest Knoten, Kanten und unbekannte Schlüssel', () => {
    const canvas = parseCanvas(SAMPLE);
    expect(canvas.nodes.map((node) => node.id)).toEqual(['a', 'b']);
    expect(canvas.nodes[0]?.['plugin']).toBe(7);
    expect(canvas.edges.map((edge) => edge.id)).toEqual(['e']);
    expect(canvas.extra).toEqual({ metadata: { version: '1.0' } });
    expect(canvas.unknownNodes).toHaveLength(1);
    expect(canvas.unknownEdges).toHaveLength(1);
  });

  it('nimmt eine leere Datei und ein leeres Objekt als leeres Canvas', () => {
    expect(parseCanvas('  \n')).toEqual(EMPTY_CANVAS);
    expect(parseCanvas('{}')).toEqual(EMPTY_CANVAS);
  });

  it('wirft bei Dateien, die kein Canvas sind', () => {
    expect(() => parseCanvas('{ "nodes": [')).toThrow(CanvasFormatError);
    expect(() => parseCanvas('[]')).toThrow(CanvasFormatError);
    expect(() => parseCanvas('{"nodes": {}}')).toThrow(CanvasFormatError);
  });

  it('bewahrt Knoten mit doppelter ID, ohne sie zu zeigen', () => {
    const node = { id: 'a', type: 'text', text: '', x: 0, y: 0, width: 1, height: 1 };
    const canvas = parseCanvas(JSON.stringify({ nodes: [node, { ...node, text: 'zwei' }] }));
    expect(canvas.nodes).toHaveLength(1);
    expect(canvas.unknownNodes).toHaveLength(1);
  });
});

describe('serializeCanvas', () => {
  it('schreibt alles zurück, auch was Mycel nicht versteht', () => {
    const written = JSON.parse(serializeCanvas(parseCanvas(SAMPLE))) as unknown;
    expect(written).toEqual(JSON.parse(SAMPLE));
  });

  it('schreibt einen Eintrag je Zeile', () => {
    const text = serializeCanvas(parseCanvas(SAMPLE));
    expect(text.split('\n').filter((line) => line.startsWith('\t\t{'))).toHaveLength(5);
  });

  it('übersteht ein leeres Canvas', () => {
    expect(parseCanvas(serializeCanvas(EMPTY_CANVAS))).toEqual(EMPTY_CANVAS);
  });
});
