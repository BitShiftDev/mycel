import { describe, expect, it } from 'vitest';
import { collapseDiff, diffLines } from './line-diff';

const mark = { same: ' ', added: '+', removed: '-' } as const;
const show = (before: string, after: string) =>
  diffLines(before, after).map((line) => mark[line.kind] + line.text);

describe('diffLines', () => {
  it('findet eingefügte, entfernte und geänderte Zeilen', () => {
    expect(show('a\nb\nc', 'a\nc\nd')).toEqual([' a', '-b', ' c', '+d']);
    expect(show('a\nb\nc', 'a\nB\nc')).toEqual([' a', '-b', '+B', ' c']);
  });

  it('behandelt leere Texte und gleiche Texte', () => {
    expect(show('', 'a')).toEqual(['+a']);
    expect(show('a', '')).toEqual(['-a']);
    expect(show('a\r\nb', 'a\nb')).toEqual([' a', ' b']);
  });

  it('gibt bei riesigen Unterschieden auf, ohne Zeilen zu verlieren', () => {
    const old = Array.from({ length: 3000 }, (_, i) => `alt ${i}`).join('\n');
    const next = Array.from({ length: 3000 }, (_, i) => `neu ${i}`).join('\n');
    expect(diffLines(old, next)).toHaveLength(6000);
  });
});

describe('collapseDiff', () => {
  it('fasst unveränderte Zeilen fern der Änderungen zusammen', () => {
    const before = ['1', '2', '3', '4', '5', '6', '7'].join('\n');
    const after = ['1', '2', '3', 'vier', '5', '6', '7'].join('\n');
    expect(collapseDiff(diffLines(before, after), 1)).toEqual([
      { kind: 'gap', count: 2 },
      { kind: 'same', text: '3' },
      { kind: 'removed', text: '4' },
      { kind: 'added', text: 'vier' },
      { kind: 'same', text: '5' },
      { kind: 'gap', count: 2 },
    ]);
  });
});
