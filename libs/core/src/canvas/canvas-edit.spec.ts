import { describe, expect, it } from 'vitest';
import { EMPTY_CANVAS, type CanvasDocument, type CanvasNode } from './canvas-data';
import {
  addNode,
  bringToFront,
  connectNodes,
  extractFragment,
  groupNodes,
  insertFragment,
  moveNodes,
  removeElements,
  renameCanvasFiles,
  setColor,
  updateNode,
  withGroupMembers,
} from './canvas-edit';

function text(id: string, x: number, y: number): CanvasNode {
  return { id, type: 'text', text: id, x, y, width: 100, height: 50 };
}

function sample(): CanvasDocument {
  let canvas = addNode(addNode(EMPTY_CANVAS, text('a', 0, 0)), text('b', 400, 0));
  canvas = connectNodes(canvas, { node: 'a', side: 'right' }, { node: 'b', side: 'left' }, 'ab');
  return canvas;
}

describe('Änderungen am Canvas', () => {
  it('liefert dasselbe Dokument, wenn sich nichts ändert', () => {
    const canvas = sample();
    expect(moveNodes(canvas, new Set(['a']), 0, 0)).toBe(canvas);
    expect(updateNode(canvas, 'a', { text: 'a' })).toBe(canvas);
    expect(removeElements(canvas, new Set(['gibt-es-nicht']))).toBe(canvas);
    expect(setColor(canvas, new Set(['a']), undefined)).toBe(canvas);
    expect(bringToFront(canvas, new Set(['b']))).toBe(canvas);
  });

  it('entfernt mit einem Knoten auch seine Kanten', () => {
    const canvas = removeElements(sample(), new Set(['b']));
    expect(canvas.nodes.map((node) => node.id)).toEqual(['a']);
    expect(canvas.edges).toEqual([]);
  });

  it('entfernt eine Kante allein', () => {
    const canvas = removeElements(sample(), new Set(['ab']));
    expect(canvas.nodes).toHaveLength(2);
    expect(canvas.edges).toEqual([]);
  });

  it('verbindet keinen Knoten mit sich selbst und nichts doppelt', () => {
    const canvas = sample();
    expect(connectNodes(canvas, { node: 'a', side: 'top' }, { node: 'a', side: 'left' })).toBe(
      canvas,
    );
    expect(connectNodes(canvas, { node: 'a', side: 'right' }, { node: 'b', side: 'left' })).toBe(
      canvas,
    );
  });

  it('setzt und entfernt Farben', () => {
    const colored = setColor(sample(), new Set(['a', 'ab']), '3');
    expect(colored.nodes[0]?.color).toBe('3');
    expect(colored.edges[0]?.color).toBe('3');
    const cleared = setColor(colored, new Set(['a']), undefined);
    expect(cleared.nodes[0]).not.toHaveProperty('color');
  });

  it('gruppiert unter den Inhalt und nimmt beim Auswählen den Inhalt mit', () => {
    const canvas = groupNodes(sample(), new Set(['a']), 'g');
    expect(canvas.nodes[0]).toMatchObject({
      id: 'g',
      type: 'group',
      x: -20,
      y: -20,
      width: 140,
      height: 90,
    });
    expect(withGroupMembers(canvas, new Set(['g']))).toEqual(new Set(['g', 'a']));
  });

  it('kopiert Ausschnitte mit neuen IDs samt der Kanten dazwischen', () => {
    const canvas = sample();
    const fragment = extractFragment(canvas, new Set(['a', 'b']));
    const result = insertFragment(canvas, fragment, { offset: { x: 20, y: 30 } });
    expect(result.document.nodes).toHaveLength(4);
    expect(result.document.edges).toHaveLength(2);
    expect(result.ids.has('a')).toBe(false);
    const copy = result.document.edges[1];
    expect(result.ids.has(copy?.fromNode ?? '')).toBe(true);
    expect(result.document.nodes[2]).toMatchObject({ x: 20, y: 30, text: 'a' });
  });

  it('fügt an einer Stelle ein', () => {
    const fragment = extractFragment(sample(), new Set(['b']));
    const result = insertFragment(EMPTY_CANVAS, fragment, { at: { x: 5, y: 6 } });
    expect(result.document.nodes[0]).toMatchObject({ x: 5, y: 6 });
    expect(result.document.edges).toEqual([]);
  });

  it('zieht umbenannte Dateien nach', () => {
    const canvas = addNode(EMPTY_CANVAS, {
      id: 'f',
      type: 'file',
      file: 'alt.md',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    });
    const renamed = renameCanvasFiles(canvas, new Map([['alt.md', 'neu/alt.md']]));
    expect(renamed.nodes[0]).toMatchObject({ file: 'neu/alt.md' });
    expect(renameCanvasFiles(canvas, new Map([['x.md', 'y.md']]))).toBe(canvas);
  });
});
