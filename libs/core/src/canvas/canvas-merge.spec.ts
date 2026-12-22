import { describe, expect, it } from 'vitest';
import { parseCanvas, type CanvasDocument } from './canvas-data';
import { mergeCanvas } from './canvas-merge';

const card = (id: string, text = id, x = 0) => ({
  id,
  type: 'text',
  text,
  x,
  y: 0,
  width: 9,
  height: 9,
});
const edge = (id: string, fromNode: string, toNode: string) => ({ id, fromNode, toNode });
const canvas = (nodes: unknown[], edges: unknown[] = [], extra = {}): CanvasDocument =>
  parseCanvas(JSON.stringify({ nodes, edges, ...extra }));
const texts = (document: CanvasDocument) => document.nodes.map((node) => node['text']);

describe('mergeCanvas', () => {
  const base = canvas([card('a'), card('b')], [edge('e', 'a', 'b')]);

  it('nimmt Änderungen an verschiedenen Karten von beiden Seiten', () => {
    const mine = canvas([card('a', 'A'), card('b'), card('m')], [edge('e', 'a', 'b')]);
    const theirs = canvas([card('a'), card('b', 'B'), card('t')], [edge('e', 'a', 'b')], { x: 1 });
    const result = mergeCanvas(base, mine, theirs);
    expect(result.conflict).toBe(false);
    expect(texts(result.canvas)).toEqual(['A', 'B', 'm', 't']);
    expect(result.canvas.extra).toEqual({ x: 1 });
  });

  it('behält bei derselben Karte die eigene Fassung und meldet den Konflikt', () => {
    const result = mergeCanvas(base, canvas([card('a', 'M'), card('b')]), canvas([card('a', 'T')]));
    expect(result.conflict).toBe(true);
    expect(texts(result.canvas)).toEqual(['M']);
  });

  it('übernimmt Löschungen samt Verbindungen', () => {
    const mine = canvas([card('a', 'A'), card('b')], [edge('e', 'a', 'b')]);
    const result = mergeCanvas(base, mine, canvas([card('a')]));
    expect(result).toMatchObject({ conflict: false, canvas: { edges: [] } });
    expect(texts(result.canvas)).toEqual(['A']);
  });

  it('lässt keine Verbindung ins Leere zeigen', () => {
    const plain = canvas([card('a'), card('b')]);
    const linked = canvas([card('a'), card('b')], [edge('n', 'a', 'b')]);
    const without = canvas([card('a')]);

    const own = mergeCanvas(plain, linked, without);
    expect(own.conflict).toBe(true);
    expect(own.canvas).toEqual(linked);

    const other = mergeCanvas(plain, without, linked);
    expect(other.conflict).toBe(true);
    expect(other.canvas).toEqual(without);
  });
});
