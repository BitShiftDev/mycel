import { describe, expect, it } from 'vitest';
import { parseLessonNote } from './lesson-note';
import { buildLessonPlan } from './lesson-plan';
import type { MaterialFile } from './material-name';
import { newNotePlace } from './new-note-name';

function file(path: string): MaterialFile {
  const parts = path.split('/');
  const name = parts.pop()!;
  const dot = name.lastIndexOf('.');
  return { path, basename: name.slice(0, dot), extension: name.slice(dot + 1), folders: parts };
}

function plan(paths: readonly string[], note: string | null = null, folderName = 'Pilzkunde') {
  return buildLessonPlan({
    folderName,
    files: paths.map(file),
    note: note === null ? null : parseLessonNote(note),
    resolve: (link) => paths.find((path) => path.endsWith(`/${link}`) || path === link) ?? null,
    today: '2026-11-10',
  });
}

const SEMESTER = [
  'Skripte/Pilzkunde_01_Einführung.pdf',
  'Skripte/Pilzkunde_02_Aufbau.pdf',
  'Skripte/Pilzkunde_03_Myzel.pdf',
  'Skripte/Pilzkunde_04_Sporen.pdf',
  'Vorlesungen/1. Vorlesung 20.10.2026.md',
  'Vorlesungen/3. Vorlesung 03.11.2026.md',
];

describe('buildLessonPlan', () => {
  it('ordnet Dateien nach Ordner und Name zu und zählt, was bis heute fehlt', () => {
    const result = plan(SEMESTER)!;
    expect(
      result.lessons.map(({ number, topic, date, state }) => [number, topic, date, state]),
    ).toEqual([
      [1, 'Einführung', '2026-10-20', 'past'],
      [2, 'Aufbau', null, 'past'],
      [3, 'Myzel', '2026-11-03', 'past'],
      [4, 'Sporen', null, 'open'],
    ]);
    expect(result.lessons[1]?.files.notes).toEqual([]);
    expect([...result.usedKinds]).toEqual(['script', 'notes']);
    expect([result.expected, result.missing]).toEqual([6, 1]);
  });

  it('zeigt Termine ohne jede Datei als Lücke, große Sprünge aber nicht', () => {
    const numbers = (paths: string[]) => plan(paths)?.lessons.map(({ number }) => number);
    expect(numbers(['Skripte/Skript 1.pdf', 'Skripte/Skript 3.pdf'])).toEqual([1, 2, 3]);
    expect(numbers(['Skripte/Skript 1.pdf', 'Skripte/Skript 30.pdf'])).toEqual([1, 30]);
  });

  it('macht aus Ordnern ohne Nummern oder mit nur einer keine Terminliste', () => {
    expect(plan(['Risotto.md', 'Kochbuch.pdf'])).toBeNull();
    expect(plan(['Skripte/Skript 1.pdf'])).toBeNull();
    expect(plan(['Skript 1.pdf', 'Skript 2.pdf'], null, 'Skripte')).toBeNull();
  });

  it('nimmt Tag, Thema und Zuordnung aus der Notiz vor dem Dateinamen', () => {
    const note = `| Termin | Datum | Thema | Skript |
| --- | --- | --- | --- |
| 1 | 21.10.2026 | Willkommen | [[Pilzkunde_02_Aufbau.pdf]] |
| 5 | 10.11.2026 | Heute | |
| 6 | 17.11.2026 | Bald | |
| – | | | [[Pilzkunde_04_Sporen.pdf]] |`;
    const result = plan(SEMESTER, note)!;
    const [first] = result.lessons;
    expect(first).toMatchObject({ topic: 'Willkommen', date: '2026-10-21' });
    expect(first?.files.script).toHaveLength(2);
    expect(result.lessons.find(({ number }) => number === 5)).toMatchObject({
      today: true,
      state: 'past',
    });
    expect(result.lessons.find(({ number }) => number === 6)?.state).toBe('future');
    expect(result.others.map(({ basename }) => basename)).toEqual(['Pilzkunde_04_Sporen']);
    expect(result.assigned.size).toBe(2);
  });

  it('legt eine Datei mit nur einem Datum zum Termin von diesem Tag', () => {
    const paths = [...SEMESTER, 'Zusammenfassungen/2026-10-20.md', 'Zusammenfassungen/Lose.md'];
    const result = plan(paths)!;
    expect(result.lessons[0]?.files.summary).toHaveLength(1);
    expect(result.unplaced.map(({ file: { basename }, kind }) => [basename, kind])).toEqual([
      ['Lose', 'summary'],
    ]);
  });
});

describe('newNotePlace', () => {
  it('benennt neue Notizen wie die vorhandenen', () => {
    const result = plan(SEMESTER, '| Termin | Datum |\n|---|---|\n| 2 | 27.10.2026 |')!;
    expect(newNotePlace(result, result.lessons[1]!, 'notes', ['Skripte', 'Vorlesungen'])).toEqual({
      folder: 'Vorlesungen',
      name: '2. Vorlesung 27.10.2026',
    });
  });

  it('nimmt ohne Vorbild Art, Nummer und Thema und den passenden Unterordner', () => {
    const result = plan(['Skripte/01 Hut: Form.pdf', 'Skripte/02 Stiel.pdf'])!;
    const [first] = result.lessons;
    expect(newNotePlace(result, first!, 'summary', ['Skripte', 'Zusammenfassungen'])).toEqual({
      folder: 'Zusammenfassungen',
      name: 'Zusammenfassung 1 Hut Form',
    });
    expect(newNotePlace(result, first!, 'notes', ['Skripte']).folder).toBe('');
  });
});
