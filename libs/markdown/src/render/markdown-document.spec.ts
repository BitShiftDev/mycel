// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MarkdownDocument, type MarkdownDocumentOptions } from './markdown-document';

/**
 * Golden-Files (Bauplan 10): `golden/<name>.md` ist die Eingabe, `golden/<name>.html` die
 * erwartete Leseansicht. Nach gewollten Änderungen mit `UPDATE_GOLDEN=1 npx vitest run` neu
 * schreiben und die Unterschiede im Diff prüfen.
 */
const GOLDEN_DIR = join(import.meta.dirname, 'golden');
const UPDATE = process.env['UPDATE_GOLDEN'] === '1';

/** Alle Abschnitte mit Typ und Zeilen, einer je Block. */
function renderAll(text: string, options: MarkdownDocumentOptions = {}): string {
  const doc = MarkdownDocument.parse(text, options);
  return doc.sections
    .map((section) => {
      const el = doc.render(section, { document, docId: 'doc' });
      return `<!-- ${section.type} ${section.lineStart}-${section.lineEnd} -->\n${el.outerHTML}\n`;
    })
    .join('');
}

describe('Golden-Files der Leseansicht', () => {
  const inputs = readdirSync(GOLDEN_DIR).filter((name) => name.endsWith('.md'));

  it.each(inputs)('%s', (name) => {
    const text = readFileSync(join(GOLDEN_DIR, name), 'utf8');
    const expectedPath = join(GOLDEN_DIR, name.replace(/\.md$/, '.html'));
    const actual = renderAll(text);
    if (UPDATE || !existsSync(expectedPath)) writeFileSync(expectedPath, actual);
    expect(actual).toBe(readFileSync(expectedPath, 'utf8'));
  });
});

describe('MarkdownDocument', () => {
  it('teilt in oberste Blöcke mit Zeilen ab 0', () => {
    const doc = MarkdownDocument.parse('# Titel\n\nAbsatz\nzweite Zeile\n\n- a\n- b\n');
    expect(doc.sections.map((s) => [s.type, s.lineStart, s.lineEnd, s.text])).toEqual([
      ['heading', 0, 0, '# Titel'],
      ['paragraph', 2, 3, 'Absatz\nzweite Zeile'],
      ['list', 5, 6, '- a\n- b'],
    ]);
  });

  it('behält Schlüssel unveränderter Abschnitte, auch wenn sie verrutschen', () => {
    const before = MarkdownDocument.parse('A\n\nB\n\nC');
    const after = MarkdownDocument.parse('A\n\nNeu\n\nhinzu\n\nB\n\nC');
    const keys = new Set(before.sections.map((section) => section.key));
    expect(after.sections.filter((section) => keys.has(section.key))).toHaveLength(3);
  });

  it('ändert den Schlüssel, wenn sich die Nummer einer Fußnote ändert', () => {
    const text = 'Erst[^b]\n\nDann[^a]\n\n[^a]: A\n[^b]: B';
    const before = MarkdownDocument.parse(text);
    const after = MarkdownDocument.parse(`Neu[^a]\n\n${text}`);
    expect(after.sections[2]?.text).toBe(before.sections[1]?.text);
    expect(after.sections[2]?.key).not.toBe(before.sections[1]?.key);
  });

  it('schreibt im strikten Modus keine Umbrüche für einfache Zeilenwechsel', () => {
    const doc = MarkdownDocument.parse('eins\nzwei', { strictLineBreaks: true });
    const section = doc.sections[0];
    if (!section) throw new Error('Kein Abschnitt');
    expect(doc.render(section, { document, docId: 'x' }).innerHTML).toBe(
      '<p dir="auto">eins\nzwei</p>',
    );
  });

  it('setzt die Darstellungs-ID in die Fußnoten', () => {
    const doc = MarkdownDocument.parse('Text[^1]\n\n[^1]: Fußnote');
    const [paragraph, , list] = doc.sections;
    if (!paragraph || !list) throw new Error('Abschnitte fehlen');
    const options = { document, docId: 'abc' };
    expect(doc.render(paragraph, options).querySelector('a')?.getAttribute('href')).toBe(
      '#fn-1-abc',
    );
    expect(doc.render(list, options).querySelector('li')?.id).toBe('fn-1-abc');
  });

  it('rendert Abschnitte eines fremden Dokuments nicht', () => {
    const section = MarkdownDocument.parse('A').sections[0];
    if (!section) throw new Error('Kein Abschnitt');
    expect(() => MarkdownDocument.parse('A').render(section, { document, docId: 'x' })).toThrow();
  });

  it('übernimmt nichts Ausführbares aus HTML', () => {
    const html = renderAll('<img src="x" onerror="alert(1)"><iframe src="https://x"></iframe>');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('iframe');
  });
});
