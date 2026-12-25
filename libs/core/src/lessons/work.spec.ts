import { loadLanguage, PROFILE_TEMPLATES, useProfile } from '@mycel/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assignInLessonNote,
  createLessonNote,
  parseLessonNote,
  setLessonDates,
} from './lesson-note';
import { buildLessonPlan } from './lesson-plan';
import { readMaterialName, topicOf, type MaterialFile } from './material-name';
import { newNotePlace } from './new-note-name';

afterEach(() => loadLanguage('de'));

function file(path: string): MaterialFile {
  const parts = path.split('/');
  const name = parts.pop()!;
  const dot = name.lastIndexOf('.');
  return { path, basename: name.slice(0, dot), extension: name.slice(dot + 1), folders: parts };
}

const assignNotes = (text: string) =>
  assignInLessonNote(text, { number: 1, kind: 'notes' }, 'A', () => false);
const setExam = (text: string) => setLessonDates(text, { rows: [], exam: '2027-02-11' });

describe('Notiz mit Terminen im Profil „Arbeit“', () => {
  it('nennt Frist und Protokoll und wird in beiden Profilen gleich gelesen', async () => {
    await useProfile(PROFILE_TEMPLATES.work);
    const text = setExam(assignNotes(createLessonNote([])));
    expect(text).toMatch(/^---\nfrist: 2027-02-11\n---\n/);
    expect(text).toContain('| Termin | Datum | Thema | Protokoll |');
    const read = parseLessonNote(text);
    expect(read).toMatchObject({
      exam: '2027-02-11',
      rows: [{ number: 1, links: { notes: ['A'] } }],
    });
    await useProfile(PROFILE_TEMPLATES.study);
    expect(parseLessonNote(text)).toEqual(read);

    await loadLanguage('en');
    await useProfile(PROFILE_TEMPLATES.work);
    const english = setExam(assignNotes(createLessonNote([])));
    expect(english).toContain('deadline: 2027-02-11');
    expect(english).toContain('| Session | Date | Topic | Minutes |');
  });

  it('schreibt in einer Notiz mit den Begriffen weiter, die sie schon hat', async () => {
    const study = '---\nklausur:\n---\n\n| Termin | Thema |\n| --- | --- |\n| 1 | Hut |\n';
    const work = '| Termin | Thema | Präsentation |\n| --- | --- | --- |\n| 1 | Start | |\n';
    expect(assignNotes(work)).toContain('| Termin | Thema | Präsentation | Protokoll |');
    expect(setExam(work)).toContain('frist: 2027-02-11');
    await useProfile(PROFILE_TEMPLATES.work);
    expect(assignNotes(study)).toContain('| Termin | Thema | Mitschrift |');
    expect(setExam(study)).toContain('klausur: 2027-02-11');
  });
});

describe('Dateinamen im Profil „Arbeit“', () => {
  const cases: readonly (readonly [string, string, number | null])[] = [
    ['Protokolle/2026-12-01 Jour fixe.md', 'notes', null],
    ['Besprechung 3 Budget.md', 'notes', 3],
    ['Meetings/Meeting 4.pdf', 'script', 4],
    ['Website_02_Präsentation.pdf', 'script', 2],
    ['Aufgaben 2.pdf', 'exercise', null],
  ];

  it('erkennt Protokolle, Besprechungen und Präsentationen', async () => {
    await useProfile(PROFILE_TEMPLATES.work);
    for (const [path, kind, number] of cases) {
      expect(readMaterialName(file(path)), path).toMatchObject({ kind, number });
    }
    expect(topicOf('Besprechung 3 Budget', 'Website')).toBe('Budget');
    expect(topicOf('Website_02_Präsentation', 'Website')).toBe('');
  });

  it('hält ein Protokoll im Studium nur mit Nummer am Anfang für eine Mitschrift', () => {
    expect(readMaterialName(file('Protokoll 3 Budget.md'))).toMatchObject({
      kind: 'notes',
      number: 3,
    });
    expect(topicOf('Protokoll 3 Budget', 'Website')).toBe('Budget');
    for (const path of ['HTTP-Protokoll.md', 'TCP Protokoll 4.pdf', 'Protokolle/UDP.md']) {
      expect(readMaterialName(file(path)).kind, path).toBeNull();
    }
    expect(topicOf('Vorlesung 5 Protokolle', 'Netze')).toBe('Protokolle');
  });
});

it('benennt neue Notizen nach dem Profil, außer es gibt schon andere Namen', async () => {
  const note = '| Termin | Thema |\n| --- | --- |\n| 1 | Start |\n| 2 | Budget |\n';
  const nameAmong = (paths: readonly string[]) => {
    const plan = buildLessonPlan({
      folderName: 'Website',
      files: paths.map(file),
      note: parseLessonNote(note),
      resolve: () => null,
      today: '2026-11-10',
    })!;
    return newNotePlace(plan, plan.lessons[1]!, 'notes', []).name;
  };
  expect(nameAmong(['Protokoll 1 Start.md'])).toBe('Protokoll 2 Budget');
  await useProfile(PROFILE_TEMPLATES.work);
  expect(nameAmong([])).toBe('Protokoll 2 Budget');
  expect(nameAmong(['Mitschrift 1 Start.md'])).toBe('Mitschrift 2 Budget');
});
