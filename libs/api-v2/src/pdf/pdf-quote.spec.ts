// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { insertBlock, quoteMarkdown } from './insert-quote';
import { cleanQuote, quoteFrom } from './pdf-quote';

afterEach(() => document.body.replaceChildren());

/** Eine Textebene, in der jedes Stück eine eigene Zeile ist. */
function page(number: number, lines: readonly string[]) {
  const layer = document.createElement('div');
  const texts = lines.map((line) => {
    const span = document.createElement('span');
    span.textContent = line;
    layer.append(span, document.createElement('br'));
    return span;
  });
  document.body.append(layer);
  return { page: number, texts };
}

function select(start: Node, startOffset: number, end: Node, endOffset: number): Selection {
  const selection = document.getSelection()!;
  selection.setBaseAndExtent(start, startOffset, end, endOffset);
  return selection;
}

describe('cleanQuote', () => {
  it('verbindet Zeilen und Trennungen', () => {
    expect(cleanQuote('Die Infra-\nstruktur  ist\nwichtig.')).toBe(
      'Die Infrastruktur ist wichtig.',
    );
    expect(cleanQuote('IT-\nInfrastruktur')).toBe('IT-Infrastruktur');
    expect(cleanQuote('Hard-\nund Software')).toBe('Hard- und Software');
    expect(cleanQuote('Ab\u00ad\nlauf')).toBe('Ablauf');
  });
});

describe('quoteFrom', () => {
  it('liest Text und Stelle innerhalb einer Seite', () => {
    const second = page(2, ['Ein Projekt', 'ist einmalig.']);
    const [a, b] = second.texts;
    const selection = select(a!.firstChild!, 4, b!.firstChild!, 12);
    expect(quoteFrom(selection, [second])).toEqual({
      text: 'Projekt ist einmalig',
      page: 2,
      range: [0, 4, 1, 12],
    });
  });

  it('trennt Kästen einer Folie, aber keine Stücke desselben Worts', () => {
    const layer = document.createElement('div');
    const boxes = [
      ['Pro', 0, 0, 30],
      ['jekt', 30, 0, 40],
      ['Winter', 200, 0, 60],
      ['Quellen', 0, 50, 70],
    ] as const;
    const texts = boxes.map(([text, left, top, width]) => {
      const span = document.createElement('span');
      span.textContent = text;
      span.getBoundingClientRect = () => new DOMRect(left, top, width, 10);
      return span;
    });
    layer.append(...texts);
    document.body.append(layer);
    const selection = select(texts[0]!.firstChild!, 0, texts[3]!.firstChild!, 7);
    expect(quoteFrom(selection, [{ page: 1, texts }])?.text).toBe('Projekt Winter Quellen');
  });

  it('nennt über zwei Seiten nur die erste', () => {
    const pages = [page(1, ['Anfang', 'mehr']), page(2, ['Ende', 'Rest'])];
    const selection = select(
      pages[0]!.texts[1]!.firstChild!,
      0,
      pages[1]!.texts[0]!.firstChild!,
      4,
    );
    expect(quoteFrom(selection, pages)).toEqual({ text: 'mehr Ende', page: 1 });
  });

  it('kommt mit Grenzen neben dem Text zurecht', () => {
    const first = page(1, ['Eins', 'Zwei']);
    const layer = first.texts[0]!.parentElement!;
    expect(quoteFrom(select(layer, 0, layer, layer.childNodes.length), [first])).toMatchObject({
      text: 'Eins Zwei',
      range: [0, 0, 1, 4],
    });
  });

  it('übergeht Markierungen außerhalb und leere', () => {
    const first = page(1, ['Text']);
    const other = document.createElement('p');
    other.textContent = 'Notiz';
    document.body.append(other);
    expect(quoteFrom(select(other.firstChild!, 0, other.firstChild!, 3), [first])).toBeNull();
    const node = first.texts[0]!.firstChild!;
    expect(quoteFrom(select(node, 2, node, 2), [first])).toBeNull();
  });
});

describe('Zitat in der Notiz', () => {
  it('verweist auf die Stelle und entschärft Markdown am Anfang', () => {
    const quote = { text: '1. Einmaligkeit', page: 3, range: [1, 0, 1, 4] } as const;
    expect(quoteMarkdown(quote, 'Skript.pdf', 'Skript [neu]')).toBe(
      '> 1\\. Einmaligkeit\n> [[Skript.pdf#page=3&selection=1,0,1,4|Skript  neu , S. 3]]',
    );
    expect(quoteMarkdown({ text: '# x', page: 1 }, 'S.pdf', 'S')).toContain('> \\# x\n');
  });

  it('steht als eigener Block hinter der Zeile mit dem Cursor', () => {
    const { text, end } = insertBlock('Eins\nZwei\n', '> Z', 2);
    expect(text).toBe('Eins\n\n> Z\n\nZwei\n');
    expect(text.slice(0, end)).toBe('Eins\n\n> Z');
    expect(insertBlock(text, '> Y', end).text).toBe('Eins\n\n> Z\n\n> Y\n\nZwei\n');
  });

  it('kommt ohne Cursor ans Ende und behält Windows-Zeilenenden', () => {
    expect(insertBlock('', '> Z', null).text).toBe('> Z\n');
    expect(insertBlock('A\r\n', '> Z\n> L', null).text).toBe('A\r\n\r\n> Z\r\n> L\r\n');
  });
});
