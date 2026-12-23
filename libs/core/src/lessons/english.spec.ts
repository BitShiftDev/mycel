import { loadLanguage } from '@mycel/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assignInLessonNote,
  createLessonNote,
  LESSON_NOTE_NAMES,
  newLessonNoteName,
  parseLessonNote,
  setLessonDates,
} from './lesson-note';
import { buildLessonPlan } from './lesson-plan';
import { readMaterialName, topicOf, type MaterialFile } from './material-name';
import { newNotePlace } from './new-note-name';

afterEach(() => loadLanguage('de'));

const GERMAN_NOTE = '# Termine\n\n| Termin | Datum |\n| --- | --- |\n| 1 | 20.10.2026 |\n';
const ENGLISH_NOTE = '# Sessions\n\n| Session | Date |\n| --- | --- |\n| 1 | 2026-10-20 |\n';

function file(path: string): MaterialFile {
  const parts = path.split('/');
  const name = parts.pop()!;
  const dot = name.lastIndexOf('.');
  return { path, basename: name.slice(0, dot), extension: name.slice(dot + 1), folders: parts };
}

function plan(paths: readonly string[], note: string | null = null) {
  return buildLessonPlan({
    folderName: 'Mycology',
    files: paths.map(file),
    note: note === null ? null : parseLessonNote(note),
    resolve: () => null,
    today: '2026-11-10',
  });
}

describe('Notiz mit Terminen auf Englisch', () => {
  it('entsteht in der Sprache der Oberfläche und wird in beiden gelesen', async () => {
    const rows = [{ number: 1, date: '2026-10-20', topic: 'Caps' }];
    const german = createLessonNote(rows);
    expect(newLessonNoteName()).toBe('Termine.md');
    expect(german).toContain('| Termin | Datum | Thema |');
    expect(german).toContain('| 1 | 20.10.2026 | Caps |');

    await loadLanguage('en');
    const english = createLessonNote(rows);
    expect(newLessonNoteName()).toBe('Sessions.md');
    expect(english).toBe(
      '---\nexam:\n---\n\n# Sessions\n\n| Session | Date | Topic |\n| --- | --- | --- |\n| 1 | 2026-10-20 | Caps |\n',
    );
    expect(LESSON_NOTE_NAMES).toEqual(['Termine.md', 'Sessions.md']);
    expect(parseLessonNote(german)).toEqual(parseLessonNote(english));
    await loadLanguage('de');
    expect(parseLessonNote(german)).toEqual(parseLessonNote(english));
  });

  it.each(['de', 'en'] as const)('behält beim Ändern ihre Sprache, Oberfläche %s', async (ui) => {
    await loadLanguage(ui);
    const assign = (text: string) =>
      assignInLessonNote(text, { number: 1, kind: 'summary' }, 'A', () => false);
    const date = (text: string) =>
      setLessonDates(text, { rows: [{ number: 2, date: '2026-10-27' }], exam: '2027-02-11' });

    expect(assign(GERMAN_NOTE)).toContain('| Termin | Datum | Zusammenfassung |');
    expect(assign(ENGLISH_NOTE)).toContain('| Session | Date | Summary |');
    expect(date(GERMAN_NOTE)).toMatch(
      /^---\nklausur: 2027-02-11\n---\n[^]*\| 2 \| 27\.10\.2026 \|/,
    );
    expect(date(ENGLISH_NOTE)).toMatch(/^---\nexam: 2027-02-11\n---\n[^]*\| 2 \| 2026-10-27 \|/);
    // Ohne Tabelle entscheidet, was sonst dasteht.
    expect(assign('---\nklausur:\n---\n')).toContain(
      '| Termin | Datum | Thema | Zusammenfassung |',
    );
    expect(assign('# Sessions\n')).toContain('| Session | Date | Topic | Summary |');
  });

  it('liest `klausur` und `exam`', () => {
    for (const name of ['klausur', 'exam']) {
      expect(parseLessonNote(`---\n${name}: 2027-02-11\n---\n`).exam).toBe('2027-02-11');
    }
  });
});

describe('Dateinamen auf Englisch', () => {
  it.each([
    ['Slides/Mycology_04.pdf', 'script', 4],
    ['Lectures/3. Lecture 2026-11-03.md', 'notes', 3],
    ['Session 5.md', 'notes', 5],
    ['Exercises/Worksheet 2.pdf', 'exercise', 2],
    ['Notes 7 Spores.md', 'notes', 7],
    ['Summary 4 Spores.md', 'summary', 4],
    ['Summaries/Mycology_04_Spores.md', 'summary', 4],
  ])('liest Art und Nummer aus „%s“', (path, kind, number) => {
    expect(readMaterialName(file(path))).toMatchObject({ kind, number });
  });

  it('nimmt Wörter wie „Unit“ nur mit Nummer aus dem Thema', () => {
    expect(topicOf('Unit 3 Spores', 'Mycology')).toBe('Spores');
    expect(topicOf('Lecture 3 Unit Testing', 'Software')).toBe('Unit Testing');
    expect(topicOf('Notes 7 Spores', 'Mycology')).toBe('Spores');
  });
});

describe('Neue Notiz zu einem Termin', () => {
  const note = '| Session | Topic |\n| --- | --- |\n| 1 | Caps |\n| 2 | Spores |\n';
  const nameAmong = (paths: readonly string[]) => {
    const result = plan(paths, note)!;
    return newNotePlace(result, result.lessons[1]!, 'notes', []).name;
  };

  it('heißt nach der Oberfläche, außer es gibt schon Namen in der anderen Sprache', async () => {
    expect(nameAmong([])).toBe('Mitschrift 2 Spores');
    expect(nameAmong(['Notes 1 Caps.md'])).toBe('Notes 2 Spores');
    await loadLanguage('en');
    expect(nameAmong([])).toBe('Notes 2 Spores');
    expect(nameAmong(['Mitschrift 1 Caps.md'])).toBe('Mitschrift 2 Spores');
  });
});
