import { describe, expect, it } from 'vitest';
import { blocksOf } from './block-cache';

const NOTE = `---
art: test
---
# Eins #

Ein Absatz. ^abs

- Punkt A
  - Unterpunkt ^unter
- Punkt B

> Ein Zitat
> über zwei Zeilen

## Zwei

| a |
| - |
| 1 |

^tabelle
`;

describe('blocksOf', () => {
  it('nennt Blöcke in der Reihenfolge im Text, Punkte einer Liste einzeln', () => {
    expect(blocksOf(NOTE).map(({ node }) => [node.type, node.id])).toEqual([
      ['yaml', undefined],
      ['heading', undefined],
      ['paragraph', 'abs'],
      ['listItem', undefined],
      ['listItem', 'unter'],
      ['listItem', undefined],
      ['blockquote', undefined],
      ['heading', undefined],
      ['table', 'tabelle'],
    ]);
  });

  it('zeigt Überschriften mit Rauten und Absätze ohne Block-ID', () => {
    const shown = blocksOf(NOTE).map(({ display }) => display);
    expect(shown).toContain('## Zwei');
    expect(shown).toContain('Ein Absatz.');
  });

  it('gibt Ebene und Text einer Überschrift mit Stellen wie in mdast an', () => {
    const heading = blocksOf(NOTE).find(({ node }) => node.depth === 2)!.node;
    const line = NOTE.split('\n').indexOf('## Zwei') + 1;
    const offset = NOTE.indexOf('## Zwei');
    expect(heading.position.start).toEqual({ line, column: 1, offset });
    expect(heading.children).toEqual([
      {
        type: 'text',
        value: 'Zwei',
        position: { start: { line, column: 4, offset: offset + 3 }, end: heading.position.end },
      },
    ]);
  });

  it('lässt den Inhalt eines Zitats hinter dem Zeichen beginnen', () => {
    const quote = blocksOf(NOTE).find(({ node }) => node.type === 'blockquote')!.node;
    const { start, end } = quote.children![0]!.position;
    expect(NOTE.slice(start.offset, end.offset)).toBe('Ein Zitat\n> über zwei Zeilen');
  });
});
