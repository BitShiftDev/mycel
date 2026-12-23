import { describe, expect, it } from 'vitest';
import { findTexts, looksGerman } from './check-texts.mjs';

const texts = (/** @type {string} */ file, /** @type {string} */ source) =>
  findTexts(file, source).map(({ line, text }) => `${line}: ${text}`);

describe('looksGerman', () => {
  it('knows umlauts, quotes, typical words and labels of one word', () => {
    for (const text of ['Öffnen', '„A“', 'Vault ist offen', 'Abbrechen', 'Synchronisierung']) {
      expect(looksGerman(text), text).toBe(true);
    }
  });

  it('leaves identifiers, paths, classes and English alone', () => {
    for (const text of [
      'karte',
      'mod-karte',
      'mycel:vault:open',
      '.mycel/workspace.json',
      'Content-Type',
      'ArrowDown',
      'Open the vault',
      'is-active mod-cta',
    ]) {
      expect(looksGerman(text), text).toBe(false);
    }
  });
});

describe('findTexts', () => {
  it('reports strings and templates with their line, also fixed locales', () => {
    const source = [
      "const a = 'Abbrechen';",
      'const b = `${n} Notizen in ${folder}`;',
      "n.toLocaleString('de');",
    ].join('\n');
    expect(texts('x.ts', source)).toEqual(['1: Abbrechen', '2: … Notizen in …', '3: de']);
  });

  it('skips comments, imports, types, the console and keys of t()', () => {
    const source = `
      // Öffnet den Vault
      import x from './öffnen';
      type Mood = 'fröhlich';
      console.warn('Nicht gefunden', \`für \${x}\`);
      t('welcome.open');
    `;
    expect(texts('x.ts', source)).toEqual([]);
  });

  it('skips statements marked as data, but only them', () => {
    const source = [
      '/** Zum Erkennen. */',
      '// check:texts Daten: Wörter in Dateinamen.',
      "const WORDS = ['Prüfung', 'Übung'];",
      "const title = 'Prüfung';",
    ].join('\n');
    expect(texts('x.ts', source)).toEqual(['4: Prüfung']);
  });

  it('skips styles and comparisons with a language', () => {
    expect(texts('x.ts', '@Component({ styles: `/* Höhe */` }) class X {}')).toEqual([]);
    expect(texts('x.ts', "if (language === 'de') run();")).toEqual([]);
  });

  it('looks into calls inside a template', () => {
    expect(texts('x.ts', "`${f('Nicht da')}`")).toEqual(['1: Nicht da']);
  });

  it('reads texts, attributes and bindings of Angular templates', () => {
    const html = [
      '<!-- Kopf der Seite -->',
      '<button title="Schließen">',
      '  Neue Notiz',
      '</button>',
      `<p [title]="'Aus der Liste'">{{ t('welcome.open') }}</p>`,
    ].join('\n');
    const expected = ['2: Schließen', '3: Neue Notiz', "5: 'Aus der Liste'"];
    expect(texts('x.html', html)).toEqual(expected);
    expect(texts('x.ts', `@Component({ template: \`${html}\` }) class X {}`)).toEqual(expected);
  });
});
