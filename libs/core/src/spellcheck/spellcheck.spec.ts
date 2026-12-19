import { describe, expect, it } from 'vitest';
import {
  contextMenuRequest,
  isLanguageCode,
  MAX_SPELL_SUGGESTIONS,
  MAX_SPELLCHECK_WORD_LENGTH,
  normalizeSpellWord,
  parseSpellcheckSettings,
  usableLanguages,
} from './spellcheck';

describe('isLanguageCode', () => {
  it('nimmt Sprachcodes wie Chromium sie kennt', () => {
    for (const code of ['de', 'de-DE', 'en-US', 'sr-Latn-RS', 'fil']) {
      expect(isLanguageCode(code), code).toBe(true);
    }
  });

  it('lehnt alles andere ab', () => {
    for (const value of ['', 'DE', 'de_DE', '../etc', 'de-DE\n', 'x'.repeat(30), 42, null]) {
      expect(isLanguageCode(value), String(value)).toBe(false);
    }
  });
});

describe('normalizeSpellWord', () => {
  it('schneidet Leerraum am Rand ab', () => {
    expect(normalizeSpellWord('  Pilzmyzel \n')).toBe('Pilzmyzel');
  });

  it('lehnt Leeres, Zeilenumbrüche, Leerzeichen und Steuerzeichen im Wort ab', () => {
    for (const value of ['', '   ', 'zwei Wörter', 'a\nb', 'a\u0000b', 'a\tb']) {
      expect(normalizeSpellWord(value), JSON.stringify(value)).toBeNull();
    }
  });

  it('lehnt zu lange Wörter und Nicht-Texte ab', () => {
    expect(normalizeSpellWord('a'.repeat(MAX_SPELLCHECK_WORD_LENGTH))).not.toBeNull();
    expect(normalizeSpellWord('a'.repeat(MAX_SPELLCHECK_WORD_LENGTH + 1))).toBeNull();
    expect(normalizeSpellWord(42)).toBeNull();
    expect(normalizeSpellWord(undefined)).toBeNull();
  });

  it('lässt Umlaute und Bindestriche stehen', () => {
    expect(normalizeSpellWord('Räucherlinge-Zucht')).toBe('Räucherlinge-Zucht');
  });
});

describe('parseSpellcheckSettings', () => {
  it('liest Schalter und Sprachen', () => {
    expect(
      parseSpellcheckSettings({ version: 1, enabled: false, languages: ['de-DE', 'en-US'] }),
    ).toEqual({
      enabled: false,
      languages: ['de-DE', 'en-US'],
    });
  });

  it('lässt Falsches weg, statt zu scheitern', () => {
    expect(parseSpellcheckSettings({ enabled: 'ja', languages: 'de-DE' })).toEqual({});
    expect(parseSpellcheckSettings({ languages: ['de-DE', 7, '../x', 'de-DE'] })).toEqual({
      languages: ['de-DE'],
    });
    for (const raw of [null, [], 'text', 3, undefined]) {
      expect(parseSpellcheckSettings(raw)).toEqual({});
    }
  });

  it('behandelt eine leere Sprachliste wie keine Angabe', () => {
    // Chromium fiele bei einer leeren Liste auf Englisch zurück.
    expect(parseSpellcheckSettings({ languages: [] })).toEqual({});
  });
});

describe('usableLanguages', () => {
  const available = ['de', 'de-DE', 'en-US'];

  it('behält bekannte Sprachen in der Reihenfolge der Wunschliste', () => {
    expect(usableLanguages(['en-US', 'de-DE'], available)).toEqual(['en-US', 'de-DE']);
  });

  it('wirft Unbekannte und Doppelte weg', () => {
    expect(usableLanguages(['de-DE', 'xx-XX', 'de-DE'], available)).toEqual(['de-DE']);
    expect(usableLanguages(['xx-XX'], available)).toEqual([]);
  });
});

describe('contextMenuRequest', () => {
  it('meldet Wort und Vorschläge, den besten zuerst', () => {
    expect(
      contextMenuRequest(
        {
          misspelledWord: 'Tesstwort',
          dictionarySuggestions: ['Testwort', 'Testwörter'],
          isEditable: true,
        },
        true,
      ),
    ).toEqual({
      misspelledWord: 'Tesstwort',
      suggestions: ['Testwort', 'Testwörter'],
      editable: true,
      spellcheckEnabled: true,
    });
  });

  it('kappt die Vorschläge und wirft Unbrauchbares weg', () => {
    const many = Array.from({ length: 12 }, (_, index) => `Wort${index}`);
    const request = contextMenuRequest(
      {
        misspelledWord: 'x',
        dictionarySuggestions: [...many, 42, '', 'y'.repeat(500)],
        isEditable: true,
      },
      true,
    );
    expect(request?.suggestions).toHaveLength(MAX_SPELL_SUGGESTIONS);
    expect(request?.suggestions[0]).toBe('Wort0');
    expect(
      contextMenuRequest(
        { misspelledWord: 'x', dictionarySuggestions: [42, '', 'y'.repeat(500)], isEditable: true },
        true,
      )?.suggestions,
    ).toEqual([]);
  });

  it('meldet ein bearbeitbares Feld auch ohne Fehler, mit Schalter aus', () => {
    expect(
      contextMenuRequest(
        { misspelledWord: '', dictionarySuggestions: [], isEditable: true },
        false,
      ),
    ).toEqual({
      misspelledWord: '',
      suggestions: [],
      editable: true,
      spellcheckEnabled: false,
    });
  });

  it('meldet nichts ohne Fehler und ohne bearbeitbares Feld', () => {
    expect(contextMenuRequest({ misspelledWord: '', isEditable: false }, true)).toBeNull();
    expect(contextMenuRequest({}, true)).toBeNull();
  });

  it('liest nur Texte und lässt Vorschläge ohne Fehler weg', () => {
    expect(contextMenuRequest({ misspelledWord: 42, isEditable: true }, true)?.misspelledWord).toBe(
      '',
    );
    expect(
      contextMenuRequest(
        { misspelledWord: '', dictionarySuggestions: ['Hallo'], isEditable: true },
        true,
      )?.suggestions,
    ).toEqual([]);
    expect(
      contextMenuRequest({ misspelledWord: 'z'.repeat(500), isEditable: false }, true),
    ).toBeNull();
  });
});
