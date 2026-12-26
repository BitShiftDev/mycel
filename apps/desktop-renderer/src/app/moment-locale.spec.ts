import moment from 'moment';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryStorage } from './memory-storage.testing';
import { applyMomentLocale, publishLanguage } from './moment-locale';

function documentWithLang(lang: string): Document {
  const doc = document.implementation.createHTMLDocument('');
  doc.documentElement.lang = lang;
  return doc;
}

afterEach(() => {
  moment.locale('en');
});

describe('applyMomentLocale', () => {
  it('follows the language of the interface', () => {
    expect(applyMomentLocale(documentWithLang('de'))).toBe('de');
    expect(moment.locale()).toBe('de');
    expect(moment('2026-12-21').format('dddd, D. MMMM')).toBe('Montag, 21. Dezember');
    expect(moment.localeData().firstDayOfWeek()).toBe(1);
  });

  it('stays with English without a language or a locale file', () => {
    expect(applyMomentLocale(documentWithLang(''))).toBe('en');
    expect(applyMomentLocale(documentWithLang('xx'))).toBe('en');
    expect(moment('2026-12-21').format('dddd')).toBe('Monday');
  });
});

describe('publishLanguage', () => {
  it('keeps the language where older plugins look for it', () => {
    const storage = new MemoryStorage();
    publishLanguage(documentWithLang('de'), storage);
    expect(storage.getItem('language')).toBe('de');

    publishLanguage(documentWithLang('en'), storage);
    expect(storage.getItem('language')).toBeNull();
  });
});
