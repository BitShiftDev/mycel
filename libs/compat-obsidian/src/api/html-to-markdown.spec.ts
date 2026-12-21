// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { htmlToMarkdown } from './html-to-markdown';

describe('htmlToMarkdown', () => {
  it('trennt Absätze und Überschriften durch Leerzeilen', () => {
    expect(
      htmlToMarkdown('<h1>Titel</h1><p>Erster   Absatz</p>\n<p>Zweiter</p><h3>Teil</h3>'),
    ).toBe('# Titel\n\nErster Absatz\n\nZweiter\n\n### Teil');
  });

  it('übersetzt Hervorhebungen und schiebt Leerraum aus den Zeichen heraus', () => {
    expect(
      htmlToMarkdown(
        '<p>Ein<b> fettes </b>Wort, <em>kursiv</em>, <del>weg</del>, <mark>gelb</mark> und <code>a`b</code></p>',
      ),
    ).toBe('Ein **fettes** Wort, *kursiv*, ~~weg~~, ==gelb== und ``a`b``');
  });

  it('schreibt Links, Bilder und interne Links', () => {
    expect(
      htmlToMarkdown(
        '<p><a href="https://example.org" title="Seite">Beispiel</a> <img src="bild.png" alt="Ein [Bild]">' +
          ' <a href="mein ziel.md">Datei</a> <a class="internal-link" data-href="Notiz">Notiz</a>' +
          ' <a class="internal-link" data-href="Notiz#Teil">anders</a> <a href="javascript:alert(1)">nur Text</a></p>',
      ),
    ).toBe(
      '[Beispiel](https://example.org "Seite") ![Ein \\[Bild\\]](bild.png) [Datei](<mein ziel.md>)' +
        ' [[Notiz]] [[Notiz#Teil|anders]] nur Text',
    );
  });

  it('baut verschachtelte und nummerierte Listen sowie Aufgaben', () => {
    expect(
      htmlToMarkdown(
        '<ul><li>Eins<ul><li>Unterpunkt</li></ul></li><li><input type="checkbox" checked> erledigt</li>' +
          '<li><input type="checkbox"> offen</li></ul><ol start="3"><li><p>Drei</p></li><li>Vier</li></ol>',
      ),
    ).toBe('- Eins\n\t- Unterpunkt\n- [x] erledigt\n- [ ] offen\n\n3. Drei\n4. Vier');
  });

  it('übernimmt Codeblöcke wörtlich mit Sprache', () => {
    expect(
      htmlToMarkdown('<pre><code class="language-ts">const a = 1;\n\n  *b* = [c];\n</code></pre>'),
    ).toBe('```ts\nconst a = 1;\n\n  *b* = [c];\n```');
    expect(htmlToMarkdown('<pre>mit ``` darin</pre>')).toBe('````\nmit ``` darin\n````');
  });

  it('setzt Zitate und Linien', () => {
    expect(htmlToMarkdown('<blockquote><p>Eins</p><p>Zwei</p></blockquote><hr><p>Ende</p>')).toBe(
      '> Eins\n>\n> Zwei\n\n---\n\nEnde',
    );
  });

  it('macht aus Tabellen GFM-Tabellen', () => {
    expect(
      htmlToMarkdown(
        '<table><thead><tr><th>Name</th><th align="right">Wert</th></tr></thead>' +
          '<tbody><tr><td>a|b</td><td>1</td></tr><tr><td><p>nur</p><p>eins</p></td></tr></tbody></table>',
      ),
    ).toBe('| Name | Wert |\n| --- | ---: |\n| a\\|b | 1 |\n| nur eins |  |');
    // Ein Backslash aus dem Text vor dem Strich ist verdoppelt und entwertet ihn nicht.
    expect(htmlToMarkdown('<table><tr><td>a\\|b</td></tr></table>')).toBe('| a\\\\\\|b |\n| --- |');
  });

  it('maskiert Zeichen, die sonst Markdown wären', () => {
    expect(
      htmlToMarkdown('<p>5 * 3 = 15, [x], $10, ==a==, snake_case, _rand_, &lt;div&gt;</p>'),
    ).toBe('5 \\* 3 = 15, \\[x\\], \\$10, \\==a\\==, snake_case, \\_rand\\_, \\<div>');
    expect(
      htmlToMarkdown('<p># keine Überschrift</p><p>1. kein Punkt</p><p>- auch nicht</p>'),
    ).toBe('\\# keine Überschrift\n\n1\\. kein Punkt\n\n\\- auch nicht');
  });

  it('übernimmt Zeilenumbrüche und lässt Skripte, Styles und Formularfelder weg', () => {
    expect(
      htmlToMarkdown(
        '<div>Zeile 1<br>Zeile 2<script>alert(1)</script><style>p{}</style><button>Klick</button></div>',
      ),
    ).toBe('Zeile 1\nZeile 2');
  });

  it('behält Unterstreichen und Hochstellen als HTML', () => {
    expect(htmlToMarkdown('<p><u>unter</u> x<sup>2</sup> <kbd>Strg</kbd></p>')).toBe(
      '<u>unter</u> x<sup>2</sup> <kbd>Strg</kbd>',
    );
  });

  it('nimmt Elemente, Dokumente und Fragmente an', () => {
    const list = document.createElement('ul');
    list.innerHTML = '<li>a</li><li>b</li>';
    expect(htmlToMarkdown(list)).toBe('- a\n- b');

    const doc = new DOMParser().parseFromString(
      '<html><head><title>T</title></head><body><p>Text</p></body></html>',
      'text/html',
    );
    expect(htmlToMarkdown(doc)).toBe('Text');

    const fragment = document.createDocumentFragment();
    fragment.append(
      'lose ',
      Object.assign(document.createElement('strong'), { textContent: 'fett' }),
    );
    expect(htmlToMarkdown(fragment)).toBe('lose **fett**');
    expect(htmlToMarkdown('')).toBe('');
  });
});
