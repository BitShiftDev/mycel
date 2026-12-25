import { loadLanguage, PROFILE_TEMPLATES, useProfile, type Profile } from '@mycel/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { groupKey, assignmentFor } from '../calendar/subject-rules';
import { readSubject } from '../calendar/subjects';
import {
  assignInLessonNote,
  createLessonNote,
  parseLessonNote,
  setLessonDates,
} from './lesson-note';
import { buildLessonPlan } from './lesson-plan';
import {
  isMaterialFolder,
  readMaterialName,
  topicOf,
  type MaterialFile,
  type MaterialKind,
} from './material-name';
import { newNotePlace } from './new-note-name';

afterEach(() => loadLanguage('de'));

const { study, work, blank } = PROFILE_TEMPLATES;

const sites: Profile = {
  ...work,
  id: 'baustellen',
  terms: {
    area: ['Baustelle', 'Baustellen'],
    meeting: ['Begehung', 'Begehungen'],
    deadline: ['Abnahme', 'Abnahmen'],
    script: 'Bauplan',
    notes: 'Bericht',
    summary: 'Überblick',
    exercise: 'Mangel',
  },
};
/** Dasselbe Profil, nachdem jemand fast alles umbenannt hat. */
const renamed: Profile = {
  ...sites,
  terms: {
    ...sites.terms,
    meeting: ['Rundgang', 'Rundgänge'],
    deadline: ['Letzte Übergabe', 'Letzte Übergaben'],
    script: 'Zeichnung',
    notes: 'Vermerk',
  },
};

function file(path: string): MaterialFile {
  const parts = path.split('/');
  const name = parts.pop()!;
  const dot = name.lastIndexOf('.');
  return { path, basename: name.slice(0, dot), extension: name.slice(dot + 1), folders: parts };
}

const assign = (text: string, kind: MaterialKind, link: string) =>
  assignInLessonNote(text, { number: 1, kind }, link, () => false);
const setExam = (text: string, exam = '2027-02-11') => setLessonDates(text, { rows: [], exam });

describe('Notiz mit Terminen und eigenen Begriffen', () => {
  const written = () =>
    (['script', 'notes', 'summary', 'exercise'] as const).reduce(
      (text, kind) => assign(text, kind, `${kind} 1`),
      setExam(createLessonNote([])),
    );
  const content = {
    exam: '2027-02-11',
    rows: [
      {
        number: 1,
        date: null,
        topic: '',
        links: {
          script: ['script 1'],
          notes: ['notes 1'],
          summary: ['summary 1'],
          exercise: ['exercise 1'],
        },
      },
    ],
  };

  it('schreibt die Begriffe des Profils und liest sie wieder', async () => {
    for (const language of ['de', 'en'] as const) {
      await loadLanguage(language);
      await useProfile(sites);
      const text = written();
      expect(text).toMatch(/^---\nabnahme: 2027-02-11\n---\n/);
      expect(text).toContain('| Bauplan | Bericht | Überblick | Mangel |');
      expect(parseLessonNote(text)).toEqual(content);
    }
  });

  it('erkennt sie nach dem Umbenennen und schreibt mit den alten Wörtern weiter', async () => {
    await useProfile(sites);
    const text = written();
    const short = assign(setExam(createLessonNote([])), 'notes', 'A');

    await useProfile(renamed, [sites]);
    expect(parseLessonNote(text)).toEqual(content);
    expect(setExam(text, '2027-03-01')).toBe(text.replace('2027-02-11', '2027-03-01'));
    expect(assign(short, 'script', 'B')).toContain('| Bericht | Bauplan |');
    const fresh = assign(setExam(createLessonNote([])), 'notes', 'A');
    expect(fresh).toContain('letzte-übergabe: 2027-02-11');
    expect(fresh).toContain('| Vermerk |');
    expect(parseLessonNote(fresh)).toMatchObject({
      exam: '2027-02-11',
      rows: [{ links: { notes: ['A'] } }],
    });
  });

  it('erkennt auch, was aus einem anderen oder gelöschten Profil stammt', async () => {
    await useProfile(sites);
    const text = written();
    for (const profile of [study, work]) {
      await useProfile(profile, [sites]);
      expect(parseLessonNote(text)).toEqual(content);
      expect(setExam(createLessonNote([]))).toContain(profile === study ? 'klausur:' : 'frist:');
    }
    await useProfile(work);
    expect(parseLessonNote(text)).toMatchObject({ exam: null, rows: [{ links: { notes: [] } }] });
  });

  it('entscheidet nach der ganzen Tabelle, wenn ein Wort die Bedeutung wechselt', async () => {
    const swapped: Profile = {
      ...sites,
      terms: { ...sites.terms, script: 'Bericht', notes: 'Notat', summary: 'Kurzfassung' },
    };
    await useProfile(sites);
    const before = written();
    await useProfile(swapped, [sites]);
    expect(parseLessonNote(before)).toEqual(content);
    const after = written();
    expect(after).toContain('| Bericht | Notat | Kurzfassung | Mangel |');
    expect(parseLessonNote(after)).toEqual(content);
  });

  it('liest, was „Leer“ geschrieben hat, in jeder Sprache und nach dem Wechsel', async () => {
    const texts: string[] = [];
    for (const [language, exam, columns] of [
      ['de', 'stichtag', 'Material | Notizen | Zusammenfassung | Aufgabe'],
      ['en', 'deadline', 'Material | Notes | Summary | Task'],
    ] as const) {
      await loadLanguage(language);
      await useProfile(blank);
      const text = written();
      expect(text).toContain(`${exam}: 2027-02-11`);
      expect(text).toContain(`| ${columns} |`);
      texts.push(text);
    }
    for (const language of ['de', 'en'] as const) {
      await loadLanguage(language);
      for (const profile of [blank, study, work, { ...blank, id: 'verein', terms: {} }]) {
        await useProfile(profile, [blank]);
        for (const text of texts) expect(parseLessonNote(text)).toEqual(content);
      }
    }
  });

  it('gibt Tabellen aus der Zeit vor „Leer“ keine neue Bedeutung', async () => {
    const text =
      '| Termin | Thema | Notizen | Material |\n| --- | --- | --- | --- |\n| 1 | A | | [[M]] |\n';
    for (const profile of [study, work]) {
      await useProfile(profile);
      expect(parseLessonNote(text).rows[0]!.links.script).toEqual([]);
    }
  });

  it('liest auch Begriffe mit einem Unterstrich', async () => {
    await useProfile({ ...sites, terms: { notes: 'Mess_Wert' } });
    const text = assign(assign(createLessonNote([]), 'notes', 'A'), 'notes', 'B');
    expect(parseLessonNote(text).rows[0]!.links.notes).toEqual(['A', 'B']);
  });

  it('nimmt für alles ohne eigenen Begriff das Wort der Vorlage', async () => {
    await useProfile({ ...sites, terms: { notes: 'Bericht' } });
    const text = assign(assign(setExam(createLessonNote([])), 'notes', 'A'), 'script', 'B');
    expect(text).toContain('frist: 2027-02-11');
    expect(text).toContain('| Bericht | Präsentation |');
  });
});

describe('Dateinamen mit eigenen Begriffen', () => {
  const cases: readonly (readonly [string, MaterialKind | null, number | null])[] = [
    ['Bericht 3 Keller.md', 'notes', 3],
    ['Berichte/Keller.md', 'notes', null],
    ['Tagesbericht 4.md', 'notes', 4],
    ['Aufgabenbericht 5.md', 'notes', 5],
    ['Zusammenfassung Bericht 3.md', 'summary', 3],
    ['Ueberblick 2.md', 'summary', 2],
    ['Mängel/Fenster.md', 'exercise', null],
    ['Rathaus_04_Bauplan.pdf', 'script', 4],
    ['Rathaus 7 Bericht.md', 'notes', 7],
    ['3. Begehung 12.11.2026.md', 'notes', 3],
    ['Rathaus 3. Begehung.pdf', 'script', 3],
    ['Begehungen/Begehung 6.md', 'notes', 6],
    ['Besprechung 3 Budget.md', 'notes', 3],
    ['Berichtsheft.md', null, null],
  ];

  it('erkennt sie, auch nach dem Umbenennen', async () => {
    for (const [profile, others] of [
      [sites, []],
      [renamed, [sites]],
    ] as const) {
      await useProfile(profile, others);
      for (const [path, kind, number] of cases) {
        expect(readMaterialName(file(path)), path).toMatchObject({ kind, number });
      }
      expect(topicOf('Begehung 3 Keller', 'Rathaus')).toBe('Keller');
      expect(topicOf('Rathaus_04_Bauplan', 'Rathaus')).toBe('');
      expect(isMaterialFolder('Begehungen')).toBe(true);
    }
    expect(readMaterialName(file('Rundgänge/Vermerk 3.md'))).toMatchObject({
      kind: 'notes',
      number: 3,
    });
  });

  it('kennt in „Leer“ dessen Wörter und die üblichen', async () => {
    for (const language of ['de', 'en'] as const) {
      await loadLanguage(language);
      await useProfile(blank);
      for (const [path, kind, number] of [
        ['Notizen 3 Garten.md', 'notes', 3],
        ['Material 4.pdf', 'script', 4],
        ['Skript 5.pdf', 'script', 5],
        ['Treffen 6 Garten.md', 'notes', 6],
        ['Protokoll 7 Garten.md', 'notes', 7],
        ['Garten.md', null, null],
      ] as const) {
        expect(readMaterialName(file(path)), path).toMatchObject({ kind, number });
      }
      expect(topicOf('Treffen 6 Garten', 'Verein')).toBe('Garten');
    }
  });

  it('liest in anderen Profilen nur, was Mycel selbst so nennt', async () => {
    await useProfile(study, [sites]);
    expect(readMaterialName(file('Bericht 3 Keller.md'))).toMatchObject({
      kind: 'notes',
      number: 3,
    });
    expect(topicOf('Bericht 3 Keller', 'Rathaus')).toBe('Keller');
    for (const path of ['Tagesbericht.md', 'Berichte/Keller.md', 'Begehung Keller.md']) {
      expect(readMaterialName(file(path)).kind, path).toBeNull();
    }
    expect(topicOf('Vorlesung 5 Berichte', 'Rathaus')).toBe('Berichte');
  });

  it('kommt mit Sonderzeichen in Begriffen zurecht', async () => {
    await useProfile({
      ...sites,
      terms: { notes: 'Info (kurz)', script: 'C++ Plan', summary: ' ' },
    });
    expect(readMaterialName(file('C++ Plan 2.pdf'))).toMatchObject({ kind: 'script', number: 2 });
    expect(readMaterialName(file('Rathaus.md')).kind).toBeNull();
    const text = assign(createLessonNote([]), 'notes', 'A');
    expect(parseLessonNote(text).rows[0]!.links.notes).toEqual(['A']);
  });

  it('benennt neue Notizen danach und führt vorhandene Namen fort', async () => {
    const note = '| Termin | Thema |\n| --- | --- |\n| 1 | Start |\n| 2 | Keller |\n';
    const nameAmong = (paths: readonly string[]) => {
      const plan = buildLessonPlan({
        folderName: 'Rathaus',
        files: paths.map(file),
        note: parseLessonNote(note),
        resolve: () => null,
        today: '2026-11-10',
      })!;
      return newNotePlace(plan, plan.lessons[1]!, 'notes', []).name;
    };
    await useProfile(sites);
    expect(nameAmong([])).toBe('Bericht 2 Keller');
    expect(nameAmong(['Protokoll 1 Start.md'])).toBe('Protokoll 2 Keller');
    await useProfile(renamed, [sites]);
    expect(nameAmong([])).toBe('Vermerk 2 Keller');
    expect(nameAmong(['Bericht 1 Start.md'])).toBe('Bericht 2 Keller');
    await useProfile(study, [sites]);
    expect(nameAmong(['Bericht 1 Start.md'])).toBe('Bericht 2 Keller');
  });
});

describe('Kalendertitel mit eigenen Begriffen', () => {
  const read = (title: string, description = '') => {
    const { subject, kind } = readSubject({ title, description });
    return [subject, kind];
  };

  it('trennt sie von der Baustelle, auch nach dem Umbenennen', async () => {
    for (const [profile, others] of [
      [sites, []],
      [renamed, [sites]],
    ] as const) {
      await useProfile(profile, others);
      expect(read('Begehung Rathaus')).toEqual(['Rathaus', 'lesson']);
      expect(read('Rathaus (Begehungen)')).toEqual(['Rathaus', 'lesson']);
      expect(read('Abnahme: Rathaus')).toEqual(['Rathaus', 'exam']);
      expect(read('Rathaus Teilabnahme')).toEqual(['Rathaus', 'exam']);
      expect(read('Rathaus', 'Herr Kran\nAbnahme')).toEqual(['Rathaus', 'exam']);
      expect(read('Besprechung zum Rathaus')).toEqual(['Rathaus', 'lesson']);
      expect(read('Rathaus Abgabe')).toEqual(['Rathaus', 'submission']);
    }
    expect(read('Rundgänge Rathaus')).toEqual(['Rathaus', 'lesson']);
    expect(read('Rathaus – letzte Übergabe')).toEqual(['Rathaus', 'exam']);
  });

  it('kennt in „Leer“ dessen Wörter', async () => {
    await useProfile(blank);
    expect(read('Treffen Verein')).toEqual(['Verein', 'lesson']);
    expect(read('Verein: Stichtag')).toEqual(['Verein', 'exam']);
  });

  it('gibt dem eigenen Begriff den Vorrang vor der üblichen Bedeutung', async () => {
    await useProfile({
      ...study,
      id: 'pruefstelle',
      terms: { meeting: ['Prüfung', 'Prüfungen'], deadline: ['Abgabe', 'Abgaben'] },
    });
    expect(read('Prüfung Aufzug', 'Prüfung')).toEqual(['Aufzug', 'lesson']);
    expect(read('Aufzug Abgabe')).toEqual(['Aufzug', 'exam']);
  });

  it('behält Zuordnungen, wenn ein Profil dazukommt oder umbenannt wird', async () => {
    const events = ['Begehung Rathaus', 'Rundgang Rathaus'].map((title) => ({
      title,
      description: '',
    }));
    for (const event of events) {
      await useProfile(work);
      const assignments = new Map([[groupKey(event), 'Rathaus']]);
      await useProfile(sites);
      expect(assignmentFor(assignments, event)).toBe('Rathaus');
      await useProfile(renamed, [sites]);
      expect(assignmentFor(assignments, event)).toBe('Rathaus');
    }
  });
});
