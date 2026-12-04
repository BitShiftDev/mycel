// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { extractMetadata } from '../metadata/extract-metadata';
import { MarkdownDocument } from '../render/markdown-document';
import { sanitizeSvg } from '../render/sanitize';
import { mathSource } from './math-source';
import { MycelNode, mycelParser } from './mycel-syntax';

/** Formeln eines Texts als `[Knoten, Quelltext]`. */
function formulas(text: string): [string, string][] {
  const found: [string, string][] = [];
  mycelParser.parse(text).iterate({
    enter: (ref) => {
      if (ref.name !== MycelNode.InlineMath && ref.name !== MycelNode.BlockMath) return;
      found.push([ref.name, mathSource(text, ref.node)]);
    },
  });
  return found;
}

function render(text: string): HTMLElement {
  const doc = MarkdownDocument.parse(text);
  const el = document.createElement('div');
  for (const section of doc.sections) el.append(doc.render(section, { document, docId: 'x' }));
  return el;
}

describe('Mathe', () => {
  it('erkennt Formeln im Satz, auch mit zwei Dollarzeichen', () => {
    expect(formulas('Es gilt $a_1 + b_2$ und $$c$$ hier.')).toEqual([
      ['InlineMath', 'a_1 + b_2'],
      ['InlineMath', 'c'],
    ]);
  });

  it.each([
    'Das kostet 5 $ bis 10 $.',
    'Von $5 bis $10.',
    'Maskiert: \\$a$',
    'Allein $ steht es.',
    'Im Code `$a$` nicht.',
    '```\n$$\nx\n$$\n```',
  ])('liest keine Formel in %j', (text) => {
    expect(formulas(text)).toEqual([]);
  });

  it('beendet eine Formel nicht an maskierten Dollarzeichen', () => {
    expect(formulas('$a \\$ b$')).toEqual([['InlineMath', 'a \\$ b']]);
  });

  it('erkennt Blöcke, auch direkt nach einem Absatz und in einer Zeile', () => {
    expect(formulas('Text\n$$\na\n\nb\n$$\nDanach\n\n$$x^2$$')).toEqual([
      ['BlockMath', 'a\n\nb'],
      ['BlockMath', 'x^2'],
    ]);
  });

  it('nimmt den Block eines Zitats ohne Zitatzeichen und endet mit dem Zitat', () => {
    expect(formulas('> $$\n> a\n> b\n> $$\n\nfrei')).toEqual([['BlockMath', 'a\nb']]);
    expect(formulas('> $$\n> a\n\n#tag')).toEqual([['BlockMath', 'a']]);
  });

  it('liest in Formeln weder Links noch Tags', () => {
    const cache = extractMetadata('$[[a]] #b$\n\n$$\n[[c]] #d\n$$\n');
    expect(cache.links).toBeUndefined();
    expect(cache.tags).toBeUndefined();
    expect(cache.sections?.map((section) => section.type)).toEqual(['paragraph', 'math']);
  });

  it('rendert Quelltext in `.math`, maskiert', () => {
    const el = render('Satz $a<b$.\n\n$$\n\\sum_i x_i\n$$');
    expect(el.querySelector('span.math.math-inline')?.textContent).toBe('a<b');
    expect(el.querySelector('div.math.math-block')?.textContent).toBe('\\sum_i x_i');
  });
});

describe('sanitizeSvg', () => {
  it('behält Zeichnung und Stil, entfernt Skripte und Handler', () => {
    const el = document.createElement('div');
    el.append(
      sanitizeSvg(
        '<svg><style>#a{}</style><script>x()</script><rect onclick="x()"/>' +
          '<a href="javascript:x()"><text>t</text></a></svg>',
        document,
      ),
    );
    expect(el.querySelector('style')).not.toBeNull();
    expect(el.querySelector('rect')).not.toBeNull();
    expect(el.innerHTML).not.toMatch(/script|onclick/);
  });
});
