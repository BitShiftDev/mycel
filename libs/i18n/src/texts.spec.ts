import { afterEach, describe, expect, it, vi } from 'vitest';
import { de } from './de';
import { neutral } from './de/neutral';
import { profileEditor } from './de/profile-editor';
import { work } from './de/work';
import { en } from './en';
import { neutral as englishNeutral } from './en/neutral';
import { profileEditor as englishProfileEditor } from './en/profile-editor';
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
import { PROFILE_TEMPLATES, type Profile } from './profile';
import { loadProfileEditorTexts } from './profile-editor-texts';
import { profileTerms, termPlaceholders, type ProfileTerms } from './profile-terms';
import {
  currentLanguage,
  currentProfile,
  knownProfiles,
  loadLanguage,
  t,
  useProfile,
} from './texts';
import { vaultWords } from './vault-words';
import { loadWorkTemplates } from './work-templates';

afterEach(() => loadLanguage('de'));

/** Alle Texte als `bereich.schlüssel` → Text. */
function flatten(texts: Record<string, Record<string, string>>): [string, string][] {
  return Object.entries(texts).flatMap(([area, entries]) =>
    Object.entries(entries).map(([key, text]): [string, string] => [`${area}.${key}`, text]),
  );
}

const placeholders = (text: string): string[] => (text.match(/\{\{.+?\}\}/g) ?? []).sort();

describe('texts', () => {
  /** Mit denen, die erst später laden. */
  const allGerman = flatten({ ...de, profileEditor });
  const allEnglish = flatten({ ...en, profileEditor: englishProfileEditor });

  it('uses the same placeholders in every language', () => {
    const english = new Map(allEnglish);
    for (const [key, text] of allGerman) {
      expect(placeholders(english.get(key) ?? ''), key).toEqual(placeholders(text));
    }
  });

  it('has no empty text', () => {
    for (const [key, text] of [...allGerman, ...allEnglish]) {
      expect(text.trim(), key).not.toBe('');
    }
  });

  it('switches with the loaded language', async () => {
    expect(t('welcome.forgetNamed', { name: 'A' })).toBe('„A“ aus der Liste entfernen');
    await loadLanguage('en');
    expect(currentLanguage()).toBe('en');
    expect(t('welcome.forgetNamed', { name: 'A' })).toBe('Remove “A” from the list');
  });

  it('loads those of the profile tab separately, in the same language', async () => {
    const name = 'A';
    expect((await loadProfileEditorTexts())('profileEditor.basedOn', { name })).toBe('Vorlage „A“');
    await loadLanguage('en');
    expect((await loadProfileEditorTexts())('profileEditor.basedOn', { name })).toBe(
      'Template “A”',
    );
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

describe('template “Blank”', () => {
  const { study, work: office, blank } = PROFILE_TEMPLATES;

  it('uses the neutral sentences with its own terms in every language', async () => {
    await useProfile(blank);
    expect(t('calendar.assignCourses')).toBe('Bereiche zuordnen');
    expect(t('subjects.lectures', { count: 2 })).toBe('2 Treffen');
    expect(t('today.beginNotes')).toBe('Notizen beginnen');
    expect(t('subjects.heading')).toBe('Wozu gehören diese Termine?');
    await loadLanguage('en');
    await useProfile(blank);
    expect(t('calendar.assignCourses')).toBe('Assign Areas');
    expect(t('calendar.exam')).toBe('Deadline');
  });

  it('has its own words for the vault, and own terms replace them', () => {
    expect(vaultWords('de', blank)).toMatchObject({
      lessonNote: 'Termine',
      lessonColumns: { topic: 'Thema', script: 'Material', notes: 'Notizen', exercise: 'Aufgabe' },
      exam: 'stichtag',
      newNotes: { notes: 'Notizen', summary: 'Zusammenfassung' },
    });
    expect(vaultWords('en', blank)).toMatchObject({
      lessonColumns: { script: 'Material', notes: 'Notes', exercise: 'Task' },
      exam: 'deadline',
    });
    const own: Profile = { ...blank, id: 'club', terms: { notes: 'Notat' } };
    expect(vaultWords('de', own).lessonColumns).toMatchObject({
      script: 'Material',
      notes: 'Notat',
    });
  });

  it('is only known in vaults that use it', async () => {
    await useProfile(blank);
    expect(knownProfiles()).toEqual([blank, study, office]);
    await useProfile(study);
    expect(knownProfiles()).toEqual([study, office]);
    await useProfile(study, [blank]);
    expect(knownProfiles()).toEqual([study, office, blank]);
  });
});

describe('own terms', () => {
  const terms: Readonly<Record<'de' | 'en', ProfileTerms>> = {
    de: {
      area: ['Baustelle', 'Baustellen'],
      meeting: ['Begehung', 'Begehungen'],
      deadline: ['Abnahme', 'Abnahmen'],
      script: 'Bauplan',
      notes: 'Bericht',
      summary: 'Überblick',
      exercise: 'Mangel',
    },
    en: {
      area: ['Site', 'Sites'],
      meeting: ['Inspection', 'Inspections'],
      deadline: ['Handover', 'Handovers'],
      script: 'Blueprint',
      notes: 'Report',
      summary: 'Overview',
      exercise: 'Defect',
    },
  };
  const sites = (language: 'de' | 'en', template: Profile = PROFILE_TEMPLATES.work): Profile => ({
    ...template,
    id: 'sites',
    terms: terms[language],
  });
  const termNames = new Set(Object.keys(termPlaceholders(terms.de)));
  const nameOf = (placeholder: string) => placeholder.slice(2, -2);
  /** Jeder Schlüssel mit seinem Text aus `t()`; was der Aufruf mitgäbe, bleibt als `{{name}}`. */
  const shown = () =>
    flatten(de).map(([key]): [string, string] => {
      const [, base, form] = /^(.*?)(?:_(one|other))?$/.exec(key)!;
      const text = t as unknown as (key: string, params: Record<string, unknown>) => string;
      return [key, text(base!, form ? { count: form === 'one' ? 1 : 2 } : {})];
    });

  it.each(['de', 'en'] as const)('leave no word from studies or work in %s', async (language) => {
    const words = {
      de: /\bf(?:ach|achs|ächer|ächern)\b|projekt|klausur|vorlesung|mitschrift|semester|stundenplan|kursnummer|besprechung|protokoll|präsentation|\bfrist|skript|übung/i,
      en: /course|lecture|\bexam\b|exams|timetable|semester|slides|exercise|project|meeting|deadline|presentation|open minutes|start minutes|subject\b/i,
    }[language];
    // Die Auswahl nennt die Vorlagen; der Rest meint etwas anderes: die Fächer des Karteikastens,
    // Programme, die Seite von Mycel auf GitHub und ein Plugin.
    const other =
      /^(?:profile\.|study\.(?:box|modeWeak|inLastBox)$|files\.|fileTree\.|about\.project$|corePlugins\.slides$)/;
    await loadLanguage(language);
    for (const template of Object.values(PROFILE_TEMPLATES)) {
      await useProfile(sites(language, template));
      const left = shown().filter(([key, text]) => !other.test(key) && words.test(text));
      expect(left).toEqual([]);
      const { templates } = await loadWorkTemplates();
      const texts = Object.values(templates).flatMap(({ name, description, text }) => [
        name,
        description,
        text,
      ]);
      expect(texts.filter((text) => words.test(text))).toEqual([]);
    }
  });

  it('cover everything that the template for work words differently', () => {
    const covered = new Map(flatten(neutral));
    expect(flatten(work).filter(([key]) => !covered.has(key))).toEqual([]);
  });

  it('change only texts that exist, and add nothing but terms to their placeholders', () => {
    for (const [base, changes] of [
      [de, neutral],
      [en, englishNeutral],
    ] as const) {
      const texts = new Map(flatten(base));
      for (const [key, text] of flatten(changes)) {
        const original = placeholders(texts.get(key) ?? 'fehlt');
        const added = placeholders(text).filter((each) => !original.includes(each));
        expect(texts.has(key), key).toBe(true);
        expect(placeholders(text), key).toEqual([...original, ...added].sort());
        expect(
          added.filter((each) => !termNames.has(nameOf(each))),
          key,
        ).toEqual([]);
        // Ein Wert aus dem Aufruf ginge einem Begriff mit demselben Namen vor.
        expect(
          original.filter((each) => termNames.has(nameOf(each))),
          key,
        ).toEqual([]);
      }
    }
  });

  it('appear in labels, sentences and plurals', async () => {
    await useProfile(sites('de'));
    expect(t('calendar.openCourse')).toBe('Baustelle öffnen');
    expect(t('calendar.assignCourses')).toBe('Baustellen zuordnen');
    expect(t('today.beginNotes')).toBe('Bericht beginnen');
    expect(t('subjects.lectures', { count: 1 })).toBe('1 Begehung');
    expect(t('subjects.lectures', { count: 2 })).toBe('2 Begehungen');
    expect(t('folderPage.examOn', { when: 'Freitag' })).toBe('Abnahme am Freitag.');
    expect(t('subjects.heading')).toBe('Wozu gehören diese Termine?');
    expect(t('today.dailyNote')).toBe('Tagesnotiz');
  });

  it('fall back to the template in the language of the interface', async () => {
    const some: Profile = { ...sites('de'), terms: { area: terms.de.area } };
    await useProfile(some);
    expect(t('calendar.openCourse')).toBe('Baustelle öffnen');
    expect(t('calendar.lecture')).toBe('Besprechung');
    await loadLanguage('en');
    await useProfile(some);
    expect(t('calendar.openCourse')).toBe('Open Baustelle');
    expect(t('calendar.lecture')).toBe('Meeting');
  });

  it('leave the texts of a template alone when there are none', async () => {
    await useProfile({ ...sites('de'), terms: {} });
    expect(t('subjects.heading')).toBe('Zu welchem Projekt gehören diese Termine?');
    expect((await loadWorkTemplates()).templates.minutes.description).toContain('Besprechung');
  });

  it('start out as the words that the templates use themselves', async () => {
    for (const language of ['de', 'en'] as const) {
      for (const template of Object.values(PROFILE_TEMPLATES)) {
        await loadLanguage(language);
        await useProfile(template);
        const { area, meeting, deadline, ...materials } = profileTerms(template, language);
        expect([t('calendar.lecture'), t('calendar.lectures')]).toEqual(meeting);
        expect([t('calendar.exam'), t('calendar.exams')]).toEqual(deadline);
        expect(t('calendar.openCourse').toLowerCase()).toContain(area[0].toLowerCase());
        expect(t('calendar.assignCourses').toLowerCase()).toContain(area[1].toLowerCase());
        for (const kind of ['script', 'notes', 'summary', 'exercise'] as const) {
          expect(t(`lessons.${kind}`)).toBe(materials[kind]);
        }
      }
    }
  });
});

describe('known profiles', () => {
  const { study, work: office } = PROFILE_TEMPLATES;
  const now: Profile = { ...office, id: 'sites', terms: { notes: 'Vermerk' } };
  const before: Profile = { ...now, terms: { notes: 'Bericht' } };
  const other: Profile = { ...study, id: 'club', terms: { notes: 'Notat' } };

  it('start with the current one and its former versions', async () => {
    expect(knownProfiles()).toEqual([study, office]);
    await useProfile(now, [other, before]);
    expect(knownProfiles()).toEqual([now, before, study, office, other]);
    await useProfile(office, [other]);
    expect(knownProfiles()).toEqual([office, study, other]);
    await useProfile(office);
    expect(knownProfiles()).toEqual([office, study]);
    await loadLanguage('de');
    expect(knownProfiles()).toEqual([study, office]);
  });

  it('put their terms into the words for the vault', () => {
    const profile: Profile = {
      ...office,
      terms: { deadline: ['Letzte Abnahme: Bau', ''], notes: 'Bericht' },
    };
    const words = vaultWords('de', profile);
    expect(words).toMatchObject({
      lessonNote: 'Termine',
      lessonColumns: { number: 'Termin', script: 'Präsentation', notes: 'Bericht' },
      exam: 'letzte-abnahme-bau',
      newNotes: { notes: 'Bericht', summary: 'Zusammenfassung' },
    });
    expect(vaultWords('en', { ...profile, terms: { deadline: ['?', '?'] } }).exam).toBe('deadline');
  });

  it('name the templates for notes, and former names stay known', async () => {
    const names = async () => {
      const { minutes, project } = (await loadWorkTemplates()).templates;
      return [minutes, project].map(({ name, otherNames }) => [name, ...otherNames]);
    };
    await useProfile(office);
    expect(await names()).toEqual([['Protokoll'], ['Projekt']]);
    await useProfile({ ...now, terms: { ...now.terms, area: ['Baustelle', 'Baustellen'] } }, [
      before,
      other,
    ]);
    expect(await names()).toEqual([
      ['Vermerk', 'Bericht', 'Protokoll', 'Notat'],
      ['Baustelle', 'Projekt', 'Fach'],
    ]);
    expect((await loadWorkTemplates()).templates.minutes.example).toBe('Vermerk Teamrunde');
    // Eine andere Vorlage heißt schon so.
    await useProfile({ ...now, terms: { notes: 'Anleitung', area: ['Protokoll', 'Protokolle'] } });
    expect(await names()).toEqual([['Protokoll'], ['Projekt']]);
  });
});

describe('work templates', () => {
  it('have the same kinds, placeholders and headings in every language', async () => {
    await useProfile(PROFILE_TEMPLATES.work);
    const german = await loadWorkTemplates();
    await loadLanguage('en');
    await useProfile(PROFILE_TEMPLATES.work);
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
