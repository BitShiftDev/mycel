import { describe, expect, it } from 'vitest';
import { compareCounts, findTexts, looksGerman } from './check-texts.mjs';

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

describe('compareCounts', () => {
  it('names files with more and with fewer texts, new files start at zero', () => {
    const result = compareCounts({ a: 3, b: 2, gone: 1, same: 1 }, { a: 4, b: 1, same: 1, neu: 1 });
    expect(result.grown).toEqual(['a', 'neu']);
    expect(result.shrunk).toEqual(['b', 'gone']);
  });

  it('only ever lowers the remembered numbers', () => {
    expect(compareCounts({ a: 3, b: 2, gone: 1 }, { a: 4, b: 1, neu: 1 }).lowered).toEqual({
      a: 3,
      b: 1,
    });
  });
});
