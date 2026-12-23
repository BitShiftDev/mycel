import { describe, expect, it } from 'vitest';
import {
  changeLanguages,
  checkWord,
  describeActiveLanguages,
  describeDictionary,
  DICTIONARY_DOWNLOAD_NOTICE,
  interfaceLanguageNames,
  languageLabel,
  matchesLanguage,
  MIN_LANGUAGE_MESSAGE,
  sortLanguages,
  type LanguageNames,
} from './spellcheck-tab-model';

const NAMES: LanguageNames = {
  of: (code) =>
    ({
      'de-DE': 'Deutsch (Deutschland)',
      'en-US': 'Englisch (USA)',
      'es-ES': 'Spanisch (Spanien)',
      'fr-FR': 'Französisch (Frankreich)',
    })[code],
};

describe('languageLabel', () => {
  it('nimmt den deutschen Namen, sonst den Code', () => {
    expect(languageLabel('de-DE', NAMES)).toBe('Deutsch (Deutschland)');
    expect(languageLabel('xx-YY', NAMES)).toBe('xx-YY');
    expect(languageLabel('xx', { of: (code) => code })).toBe('xx');
  });

  it('fällt bei einem Fehler von Intl auf den Code zurück', () => {
    expect(
      languageLabel('de-DE', {
        of: () => {
          throw new RangeError('ungültig');
        },
      }),
    ).toBe('de-DE');
  });

  it('übersetzt mit Intl.DisplayNames ins Deutsche', () => {
    expect(languageLabel('de-DE', interfaceLanguageNames())).toMatch(/^Deutsch/);
    expect(languageLabel('en-US', interfaceLanguageNames())).toMatch(/^Englisch/);
  });
});

describe('sortLanguages und matchesLanguage', () => {
  it('sortiert nach dem deutschen Namen, nicht nach dem Code', () => {
    expect(sortLanguages(['fr-FR', 'en-US', 'de-DE', 'es-ES'], NAMES)).toEqual([
      'de-DE',
      'en-US',
      'fr-FR',
      'es-ES',
    ]);
  });

  it('findet nach Name und Code, ohne Groß-/Kleinschreibung und Akzente', () => {
    expect(matchesLanguage('fr-FR', 'franz', NAMES)).toBe(true);
    expect(matchesLanguage('fr-FR', 'FRANZÖSISCH', NAMES)).toBe(true);
    expect(matchesLanguage('fr-FR', 'franzosisch', NAMES)).toBe(true);
    expect(matchesLanguage('fr-FR', 'fr-f', NAMES)).toBe(true);
    expect(matchesLanguage('fr-FR', 'deutsch', NAMES)).toBe(false);
  });

  it('trifft bei leerer Suche alles', () => {
    expect(matchesLanguage('fr-FR', '', NAMES)).toBe(true);
    expect(matchesLanguage('fr-FR', '   ', NAMES)).toBe(true);
  });
});

describe('describeDictionary', () => {
  it('sagt in Klartext, wie es um das Wörterbuch steht', () => {
    expect(describeDictionary('loading')).toBe('Wörterbuch wird geladen …');
    expect(describeDictionary(undefined)).toBe('Wörterbuch wird geladen …');
    expect(describeDictionary('ready')).toBe('Bereit');
    expect(describeDictionary('failed')).toBe(
      'Download fehlgeschlagen. Besteht eine Internetverbindung?',
    );
  });

  it('nennt den Download in dem einen Satz, den die Oberfläche zeigen muss', () => {
    expect(DICTIONARY_DOWNLOAD_NOTICE).toContain('vom Server von Google');
    expect(DICTIONARY_DOWNLOAD_NOTICE).toContain('einmalig');
    expect(DICTIONARY_DOWNLOAD_NOTICE).toContain('offline');
  });
});

describe('changeLanguages', () => {
  it('hängt neue Sprachen hinten an und lässt die Reihenfolge der übrigen', () => {
    expect(changeLanguages(['de-DE', 'en-US'], 'fr-FR', true)).toEqual({
      languages: ['de-DE', 'en-US', 'fr-FR'],
    });
    expect(changeLanguages(['de-DE'], 'de-DE', true)).toEqual({ languages: ['de-DE'] });
  });

  it('nimmt eine Sprache heraus, solange eine bleibt', () => {
    expect(changeLanguages(['de-DE', 'en-US'], 'de-DE', false)).toEqual({ languages: ['en-US'] });
  });

  it('lässt die letzte aktive Sprache nicht ausschalten', () => {
    expect(changeLanguages(['de-DE'], 'de-DE', false)).toEqual({ error: MIN_LANGUAGE_MESSAGE });
  });

  it('verändert die übergebene Liste nicht', () => {
    const active = ['de-DE'];
    changeLanguages(active, 'en-US', true);
    expect(active).toEqual(['de-DE']);
  });
});

describe('checkWord', () => {
  it('nimmt ein Wort ohne Leerraum am Rand', () => {
    expect(checkWord('  Mycel ')).toEqual({ word: 'Mycel' });
  });

  it('nennt den Grund für unbrauchbare Eingaben', () => {
    expect(checkWord('   ')).toEqual({ error: 'Gib ein Wort ein.' });
    expect(checkWord('zwei Wörter')).toEqual({
      error: 'Ein Wort darf kein Leerzeichen und keinen Zeilenumbruch enthalten.',
    });
    expect(checkWord('a\nb')).toMatchObject({ error: expect.stringContaining('Zeilenumbruch') });
    expect(checkWord('x'.repeat(101))).toEqual({
      error: 'Das Wort ist zu lang (höchstens 100 Zeichen).',
    });
  });
});

describe('describeActiveLanguages', () => {
  it('zählt die aktiven Sprachen mit Namen auf', () => {
    expect(describeActiveLanguages(['de-DE', 'en-US'], NAMES)).toBe(
      'Deutsch (Deutschland), Englisch (USA)',
    );
    expect(describeActiveLanguages([], NAMES)).toBe('Keine');
  });
});
