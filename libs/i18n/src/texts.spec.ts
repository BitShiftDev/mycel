import { afterEach, describe, expect, it, vi } from 'vitest';
import { de } from './de';
import { work } from './de/work';
import { en } from './en';
import { work as englishWork } from './en/work';
import {
  formatDate,
  formatDateRange,
  formatNumber,
  formatRelativeTime,
  formatTime,
  formatTimeRange,
  textComparer,
} from './format';
import { languageArgument, languageFromArguments, parseLanguage } from './language';
import { PROFILE_TEMPLATES } from './profile';
import { currentLanguage, currentProfile, loadLanguage, t, useProfile } from './texts';
import { loadWorkTemplates } from './work-templates';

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

describe('profile', () => {
  it('changes only texts that exist, with the same placeholders and all plural forms', () => {
    for (const [base, changes] of [
      [de, work],
      [en, englishWork],
    ] as const) {
      const texts = new Map(flatten(base));
      const changed = new Map(flatten(changes));
      for (const [key, text] of changed) {
        expect(placeholders(text), key).toEqual(placeholders(texts.get(key) ?? 'fehlt'));
        expect(text, key).not.toBe(texts.get(key));
        const plural = /^(.*)_(?:one|other)$/.exec(key)?.[1];
        if (plural)
          expect(changed.has(`${plural}_one`) && changed.has(`${plural}_other`)).toBe(true);
      }
    }
  });

  it('leaves no word from university in the texts for work', () => {
    const academic =
      /klausur|vorlesung|mitschrift|\bf(?:ach|ächer)\b|semester|stundenplan|lecture|exam\b|course|timetable/i;
    // Der Lernbereich ist im Profil „Arbeit“ ausgeblendet, die Auswahl nennt beide Profile.
    const hidden = /^(?:study|profile)\./;
    for (const [base, changes] of [
      [de, work],
      [en, englishWork],
    ] as const) {
      const texts = new Map([...flatten(base), ...flatten(changes)]);
      const left = [...texts].filter(([key, text]) => !hidden.test(key) && academic.test(text));
      expect(left).toEqual([]);
    }
  });

  it('switches back and forth, and starts over with a new language', async () => {
    expect(currentProfile().id).toBe('study');
    await useProfile(PROFILE_TEMPLATES.work);
    expect(t('today.beginNotes')).toBe('Protokoll beginnen');
    expect(t('subjects.lectures', { count: 2 })).toBe('2 Besprechungen');
    expect(t('today.dailyNote')).toBe('Tagesnotiz');
    await useProfile(PROFILE_TEMPLATES.study);
    expect(t('today.beginNotes')).toBe('Mitschrift beginnen');

    await loadLanguage('en');
    await useProfile(PROFILE_TEMPLATES.work);
    expect(t('calendar.lecture')).toBe('Meeting');
    await loadLanguage('de');
    expect(currentProfile().id).toBe('study');
    expect(t('calendar.lecture')).toBe('Vorlesung');
  });
});

describe('work templates', () => {
  it('have the same kinds, placeholders and headings in every language', async () => {
    const german = await loadWorkTemplates();
    await loadLanguage('en');
    const english = await loadWorkTemplates();
    expect(german.templates.minutes.name).toBe('Protokoll');
    expect(english.templates.minutes.name).toBe('Minutes');
    expect(Object.keys(english.templates)).toEqual(Object.keys(german.templates));
    const count = (text: string, pattern: RegExp) => (text.match(pattern) ?? []).length;
    for (const [id, { text }] of Object.entries(german.templates)) {
      const other = english.templates[id as keyof typeof english.templates].text;
      for (const pattern of [/\{\{/g, /^## /gm, /^- \[ \]/gm, /^\S+:/gm]) {
        expect(count(other, pattern), `${id} ${pattern}`).toBe(count(text, pattern));
      }
      expect(text).toMatch(/^---\n[\s\S]+\n---\n# \{\{title\}\}\n/);
    }
  });
});

describe('formats', () => {
  const day = Date.UTC(2026, 11, 23);

  it('names the half of the day once', async () => {
    const at = (hour: number) => new Date(2026, 0, 5, hour, 30);
    expect(formatTimeRange(at(10), at(12))).toBe('10:30–12:30');
    await loadLanguage('en');
    expect(formatTimeRange(at(10), at(12))).toMatch(/^10:30\sAM–12:30\sPM$/);
    expect(formatTimeRange(at(14), at(16))).toMatch(/^2:30–4:30\sPM$/);
  });

  it('follow the language', async () => {
    const date = { dateStyle: 'long', timeZone: 'UTC' } as const;
    expect(formatNumber(1234.5)).toBe('1.234,5');
    expect(formatDate(day, date)).toBe('23. Dezember 2026');
    expect(formatRelativeTime(-1, 'day')).toBe('gestern');
    expect(formatTime(new Date(2026, 0, 5, 18, 5))).toBe('18:05');
    expect(formatDateRange(day, day + 2 * 86_400_000, date)).toBe('23.–25. Dezember 2026');

    await loadLanguage('en');
    expect(formatNumber(1234.5)).toBe('1,234.5');
    expect(formatDate(day, date)).toBe('December 23, 2026');
    expect(formatRelativeTime(-1, 'day')).toBe('yesterday');
    expect(formatTime(new Date(2026, 0, 5, 18, 5))).toMatch(/^6:05\sPM$/);
    expect(formatDateRange(day, day + 2 * 86_400_000, date)).toMatch(/^December 23\s–\s25, 2026$/);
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
