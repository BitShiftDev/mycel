import { describe, expect, it } from 'vitest';
import { createTranslator } from './translator';

const texts = {
  notes: {
    title: 'Notizen: alle',
    open: '„{{name}}“ öffnen',
    count_one: 'Eine Notiz',
    count_other: '{{count, number}} Notizen in {{folder}}',
  },
} as const;

describe('createTranslator', () => {
  const t = createTranslator('de', texts);

  it('returns the text, including one with a colon', () => {
    expect(t('notes.title')).toBe('Notizen: alle');
  });

  it('picks the plural form and formats numbers for the language', () => {
    expect(t('notes.count', { count: 1, folder: 'A' })).toBe('Eine Notiz');
    expect(t('notes.count', { count: 1234, folder: 'A' })).toBe('1.234 Notizen in A');
    expect(createTranslator('en', texts)('notes.count', { count: 1234, folder: 'A' })).toBe(
      '1,234 Notizen in A',
    );
  });

  it('inserts names as they are, even when they look like markup or placeholders', () => {
    for (const name of ['A & B <b>', '{{name}}', '$t(notes.title)', '$&', '']) {
      expect(t('notes.open', { name })).toBe(`„${name}“ öffnen`);
    }
  });

  it('rejects unknown keys and missing values at compile time', () => {
    // Nur die Typen zählen hier; `npm run typecheck` prüft sie.
    const wrong = () => [
      // @ts-expect-error unbekannter Schlüssel
      t('notes.unknown'),
      // @ts-expect-error `name` fehlt
      t('notes.open'),
      // @ts-expect-error falscher Platzhalter
      t('notes.open', { title: 'A' }),
      // @ts-expect-error `count` fehlt
      t('notes.count', { folder: 'A' }),
      // @ts-expect-error der Text nimmt keine Werte
      t('notes.title', { name: 'A' }),
    ];
    expect(wrong).toBeTypeOf('function');
  });
});
