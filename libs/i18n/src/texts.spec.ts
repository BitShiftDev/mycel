import { afterEach, describe, expect, it, vi } from 'vitest';
import { de } from './de';
import { en } from './en';
import { formatDate, formatNumber, formatRelativeTime, textComparer } from './format';
import { languageArgument, languageFromArguments, parseLanguage } from './language';
import { currentLanguage, loadLanguage, t } from './texts';

afterEach(() => loadLanguage('de'));

/** Alle Texte als `bereich.schlüssel` → Text. */
function flatten(texts: Record<string, Record<string, string>>): [string, string][] {
  return Object.entries(texts).flatMap(([area, entries]) =>
    Object.entries(entries).map(([key, text]): [string, string] => [`${area}.${key}`, text]),
  );
}

const placeholders = (text: string) => (text.match(/\{\{.+?\}\}/g) ?? []).sort();

describe('texts', () => {
  it('uses the same placeholders in every language', () => {
    const english = new Map(flatten(en));
    for (const [key, text] of flatten(de)) {
      expect(placeholders(english.get(key) ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('has no empty text', () => {
    for (const [key, text] of [...flatten(de), ...flatten(en)]) {
      expect(text.trim(), key).not.toBe('');
    }
  });

  it('switches with the loaded language', async () => {
    expect(t('welcome.forgetNamed', { name: 'A' })).toBe('„A“ aus der Liste entfernen');
    await loadLanguage('en');
    expect(currentLanguage()).toBe('en');
    expect(t('welcome.forgetNamed', { name: 'A' })).toBe('Remove “A” from the list');
  });

  it('fails loudly when a text is needed before a language is loaded', async () => {
    vi.resetModules();
    const fresh = await import('./texts');
    expect(() => fresh.t('welcome.open')).toThrow('welcome.open');
  });
});

describe('formats', () => {
  const day = Date.UTC(2026, 11, 23);

  it('follow the language', async () => {
    const date = { dateStyle: 'long', timeZone: 'UTC' } as const;
    expect(formatNumber(1234.5)).toBe('1.234,5');
    expect(formatDate(day, date)).toBe('23. Dezember 2026');
    expect(formatRelativeTime(-1, 'day')).toBe('gestern');

    await loadLanguage('en');
    expect(formatNumber(1234.5)).toBe('1,234.5');
    expect(formatDate(day, date)).toBe('December 23, 2026');
    expect(formatRelativeTime(-1, 'day')).toBe('yesterday');
  });

  it('sort names by number and without case', () => {
    expect(['Teil 10', 'b', 'Ä', 'C', 'Teil 9'].sort(textComparer())).toEqual([
      'Ä',
      'b',
      'C',
      'Teil 9',
      'Teil 10',
    ]);
  });
});

describe('language', () => {
  it('reads codes with region and any case', () => {
    expect(parseLanguage('en-GB')).toBe('en');
    expect(parseLanguage(' DE_at ')).toBe('de');
    expect(parseLanguage('fr')).toBeNull();
    expect(parseLanguage('')).toBeNull();
    expect(parseLanguage(undefined)).toBeNull();
  });

  it('travels to the window as an argument', () => {
    expect(languageFromArguments(['mycel', languageArgument('en')])).toBe('en');
    expect(languageFromArguments(['mycel'])).toBe('de');
    expect(languageFromArguments(['mycel', '--mycel-language=xx'])).toBe('de');
  });
});
