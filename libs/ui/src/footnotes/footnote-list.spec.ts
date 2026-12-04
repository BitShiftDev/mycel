import type { CachedMetadata } from '@mycel/api-v2';
import { describe, expect, it } from 'vitest';
import { footnoteList, nextReference } from './footnote-list';

function item(id: string, from: number, to = from + 4) {
  return {
    id,
    position: {
      start: { line: 0, col: from, offset: from },
      end: { line: 0, col: to, offset: to },
    },
  };
}

describe('footnoteList', () => {
  const text = 'A[^b] B[^a] C[^b] D[^x]\n\n[^a]: Erste\n  Zeile\n[^b]: Zweite\n[^c]: Ohne Verweis';
  const defA = text.indexOf('[^a]:');
  const defB = text.indexOf('[^b]:');
  const defC = text.indexOf('[^c]:');
  const metadata: CachedMetadata = {
    footnoteRefs: [item('b', 1), item('a', 7), item('b', 13), item('x', 19)],
    footnotes: [
      item('a', defA, text.indexOf('\n[^b]')),
      item('b', defB, text.indexOf('\n[^c]')),
      item('c', defC, text.length),
    ],
  };

  it('nummeriert nach dem ersten Verweis und hängt Unverwiesenes an', () => {
    const { footnotes } = footnoteList(metadata, text);
    expect(footnotes.map((entry) => [entry.id, entry.number, entry.text])).toEqual([
      ['b', 1, 'Zweite'],
      ['a', 2, 'Erste Zeile'],
      ['c', null, 'Ohne Verweis'],
    ]);
    expect(footnotes[0]?.references).toEqual([1, 13]);
    expect(footnotes[0]?.offset).toBe(defB);
  });

  it('listet Verweise ohne Definition getrennt', () => {
    expect(footnoteList(metadata, text).missing).toEqual([{ id: 'x', references: [19] }]);
  });

  it('kommt ohne Metadaten aus', () => {
    expect(footnoteList(null, '')).toEqual({ footnotes: [], missing: [] });
  });

  it('kürzt lange Definitionen', () => {
    const long = `[^l]: ${'x'.repeat(300)}`;
    const { footnotes } = footnoteList({ footnotes: [item('l', 0, long.length)] }, long);
    expect(footnotes[0]?.text).toHaveLength(160);
    expect(footnotes[0]?.text.endsWith('…')).toBe(true);
  });
});

describe('nextReference', () => {
  it('springt zum nächsten Verweis und dann wieder zum ersten', () => {
    expect(nextReference([5, 20], null)).toBe(5);
    expect(nextReference([5, 20], 5)).toBe(20);
    expect(nextReference([5, 20], 25)).toBe(5);
    expect(nextReference([], 3)).toBeNull();
  });
});
