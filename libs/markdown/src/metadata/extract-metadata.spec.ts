import { describe, expect, it } from 'vitest';
import { extractMetadata } from './extract-metadata';

/** Nur Zeile und Spalte von Anfang und Ende, kompakt für Erwartungen. */
function span(item: {
  position: { start: { line: number; col: number }; end: { line: number; col: number } };
}) {
  const { start, end } = item.position;
  return `${start.line}:${start.col}-${end.line}:${end.col}`;
}

describe('extractMetadata', () => {
  it('liefert für leeren Text ein leeres Objekt', () => {
    expect(extractMetadata('')).toEqual({});
  });

  describe('Links und Einbettungen', () => {
    it('liest Wiki-Links mit Abschnitt, Block und Alias', () => {
      const { links } = extractMetadata('Siehe [[Notiz]], [[Ordner/B#Teil|hier]] und [[C#^abc]].');
      expect(
        links?.map(({ link, displayText, original }) => ({ link, displayText, original })),
      ).toEqual([
        { link: 'Notiz', displayText: 'Notiz', original: '[[Notiz]]' },
        { link: 'Ordner/B#Teil', displayText: 'hier', original: '[[Ordner/B#Teil|hier]]' },
        { link: 'C#^abc', displayText: 'C#^abc', original: '[[C#^abc]]' },
      ]);
      expect(links?.[0]?.position).toEqual({
        start: { line: 0, col: 6, offset: 6 },
        end: { line: 0, col: 15, offset: 15 },
      });
    });

    it('liest interne Markdown-Links dekodiert und überspringt externe', () => {
      const { links } = extractMetadata(
        '[Text](Ordner/Ziel%20x.md) [web](https://example.com) [mail](mailto:a@b.c) [<b>](<Mit Leer.md>)',
      );
      expect(links?.map((link) => [link.link, link.displayText])).toEqual([
        ['Ordner/Ziel x.md', 'Text'],
        ['Mit Leer.md', '<b>'],
      ]);
    });

    it('trennt Einbettungen von Links', () => {
      const metadata = extractMetadata('![[Bild.png|300]] ![alt](Anhang/foto.jpg) [[Link]]');
      expect(metadata.embeds?.map((embed) => [embed.link, embed.displayText])).toEqual([
        ['Bild.png', '300'],
        ['Anhang/foto.jpg', 'alt'],
      ]);
      expect(metadata.links?.map((link) => link.link)).toEqual(['Link']);
    });

    it('ignoriert Verweise in Code und Kommentaren', () => {
      const metadata = extractMetadata(
        '`[[a]]` %%[[b]]%% <!-- [[c]] -->\n\n```\n[[d]] #tag [^1]\n```\n\n    [[e]]\n',
      );
      expect(metadata.links).toBeUndefined();
      expect(metadata.tags).toBeUndefined();
      expect(metadata.footnoteRefs).toBeUndefined();
    });
  });

  describe('Tags und Überschriften', () => {
    it('liest Tags samt Raute und Unter-Tags, auch in Überschriften', () => {
      const { tags } = extractMetadata('# Kopf #projekt\n\nText #a/b-c und #123 nicht');
      expect(tags?.map((tag) => tag.tag)).toEqual(['#projekt', '#a/b-c']);
    });

    it('liest ATX- und Setext-Überschriften ohne Markierungen', () => {
      const { headings } = extractMetadata('# Eins #\n\n### Drei ###\n\nZwei\n---\n');
      expect(headings?.map(({ heading, level }) => [heading, level])).toEqual([
        ['Eins', 1],
        ['Drei', 3],
        ['Zwei', 2],
      ]);
      expect(headings && span(headings[2]!)).toBe('4:0-5:3');
    });
  });

  describe('Abschnitte und Block-IDs', () => {
    const text = [
      '---',
      'titel: x',
      '---',
      '# Kopf',
      '',
      'Absatz mit ID ^abs-1',
      '',
      '> [!note]- Hinweis',
      '> Inhalt',
      '',
      '> Zitat',
      '',
      '| a |',
      '| - |',
      '| 1 |',
      '',
      '^tabelle',
      '',
      '```js',
      'x',
      '```',
      '***',
      '',
    ].join('\n');

    it('ordnet oberste Blöcke einem Typ zu', () => {
      expect(extractMetadata(text).sections?.map((section) => section.type)).toEqual([
        'yaml',
        'heading',
        'paragraph',
        'callout',
        'blockquote',
        'table',
        'paragraph',
        'code',
        'thematicBreak',
      ]);
    });

    it('liest Block-IDs am Absatzende und allein nach einem Block', () => {
      const { blocks, sections } = extractMetadata(text);
      expect(Object.keys(blocks ?? {})).toEqual(['abs-1', 'tabelle']);
      expect(blocks?.['abs-1'] && span(blocks['abs-1'])).toBe('5:0-5:20');
      expect(blocks?.['tabelle']?.position).toEqual(sections?.[5]?.position);
      expect(sections?.[2]?.id).toBe('abs-1');
      expect(sections?.[5]?.id).toBe('tabelle');
    });

    it('beendet Abschnitte vor abschließendem Leerraum', () => {
      const { sections } = extractMetadata('Absatz\n\n\n');
      expect(sections?.map(span)).toEqual(['0:0-0:6']);
    });
  });

  describe('Listenpunkte', () => {
    const text = ['Intro', '', '- eins ^li', '  - [ ] zwei', '    - drei', '- [x] vier', ''].join(
      '\n',
    );

    it('liest Aufgaben, Eltern und Block-IDs', () => {
      const { listItems, blocks } = extractMetadata(text);
      expect(listItems?.map(({ task, parent, id }) => ({ task, parent, id }))).toEqual([
        { task: undefined, parent: -2, id: 'li' },
        { task: ' ', parent: 2, id: undefined },
        { task: undefined, parent: 3, id: undefined },
        { task: 'x', parent: -2, id: undefined },
      ]);
      expect(blocks?.['li'] && span(blocks['li'])).toBe('2:0-2:10');
    });

    it('lässt Unterpunkte aus dem Bereich eines Punkts heraus', () => {
      const { listItems } = extractMetadata(text);
      expect(listItems?.map(span)).toEqual(['2:0-2:10', '3:2-3:12', '4:4-4:10', '5:0-5:10']);
    });

    it('zählt eine Liste in der ersten Zeile als Eltern 0', () => {
      const { listItems } = extractMetadata('- a\n- b');
      expect(listItems?.map((item) => Object.is(item.parent, 0))).toEqual([true, true]);
    });
  });

  describe('Frontmatter', () => {
    it('liest YAML, Position und Links in Werten', () => {
      const metadata = extractMetadata(
        [
          '---',
          'tags: [a, b]',
          'aliases: Zweitname',
          'quelle: "[[Buch|Das Buch]]"',
          'verwandt:',
          '  - "[[Eins]]"',
          '  - kein Link',
          '---',
          'Text',
        ].join('\n'),
      );
      expect(metadata.frontmatter).toEqual({
        tags: ['a', 'b'],
        aliases: 'Zweitname',
        quelle: '[[Buch|Das Buch]]',
        verwandt: ['[[Eins]]', 'kein Link'],
      });
      expect(metadata.frontmatterPosition && span({ position: metadata.frontmatterPosition })).toBe(
        '0:0-7:3',
      );
      expect(metadata.frontmatterLinks).toEqual([
        { key: 'quelle', link: 'Buch', original: '[[Buch|Das Buch]]', displayText: 'Das Buch' },
        { key: 'verwandt.0', link: 'Eins', original: '[[Eins]]', displayText: 'Eins' },
      ]);
    });

    it('lässt ungültiges YAML weg, behält aber die Position', () => {
      const metadata = extractMetadata('---\na: [offen\n---\n');
      expect(metadata.frontmatter).toBeUndefined();
      expect(metadata.frontmatterPosition).toBeDefined();
    });

    it('nimmt nur Zuordnungen als Frontmatter', () => {
      expect(extractMetadata('---\n- a\n- b\n---\n').frontmatter).toBeUndefined();
    });
  });

  describe('Fußnoten und Referenzlinks', () => {
    it('liest Definitionen und Verweise', () => {
      const metadata = extractMetadata(
        'Text[^1] und [^lang].\n\n[^1]: Kurz\n[^lang]: Eine längere Fußnote\n',
      );
      expect(metadata.footnotes?.map((note) => [note.id, span(note)])).toEqual([
        ['1', '2:0-2:10'],
        ['lang', '3:0-3:29'],
      ]);
      expect(metadata.footnoteRefs?.map((ref) => ref.id)).toEqual(['1', 'lang']);
      expect(metadata.sections?.map((section) => section.type)).toEqual([
        'paragraph',
        'footnoteDefinition',
        'footnoteDefinition',
      ]);
    });

    it('zählt Referenzlinks nur mit Definition', () => {
      const metadata = extractMetadata(
        'Siehe [quelle], [Text][Quelle] und [fehlt].\n\n[quelle]: https://example.com\n',
      );
      expect(metadata.referenceLinks?.map(({ id, link }) => [id, link])).toEqual([
        ['quelle', 'https://example.com'],
        ['Quelle', 'https://example.com'],
      ]);
    });
  });
});
