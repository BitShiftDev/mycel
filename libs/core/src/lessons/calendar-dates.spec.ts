import { describe, expect, it } from 'vitest';
import type { CalendarDate, CalendarDates } from './calendar-dates';
import { createLessonNote, parseLessonNote, setLessonDates } from './lesson-note';
import { buildLessonPlan } from './lesson-plan';
import type { MaterialFile } from './material-name';

const TODAY = '2026-11-10';

function date(day: string, hour = 18): CalendarDate {
  const start = Date.parse(`${day}T${hour}:00Z`);
  return { day, start, end: start + 5_400_000, allDay: false, location: 'Raum 3' };
}

function dates(lessons: readonly string[], more: Partial<CalendarDates> = {}): CalendarDates {
  return {
    lessons: lessons.map((day) => date(day)),
    exams: [],
    submissions: [],
    hasStart: true,
    ...more,
  };
}

function file(path: string): MaterialFile {
  const parts = path.split('/');
  const [basename = '', extension = ''] = parts.pop()!.split(/\.(?=[^.]*$)/);
  return { path, basename, extension, folders: parts };
}

function plan(paths: readonly string[], calendar: CalendarDates | null, note?: string) {
  return buildLessonPlan({
    folderName: 'Pilzkunde',
    files: paths.map(file),
    note: note === undefined ? null : parseLessonNote(note),
    resolve: () => null,
    today: TODAY,
    calendar,
  });
}

const days = (result: ReturnType<typeof plan>) =>
  result?.lessons.map(({ number, date: day }) => [number, day]);
const loose = (result: ReturnType<typeof plan>) =>
  result?.calendar?.loose.map(({ number, date: { day } }) => [number, day]);

const note = (...rows: (readonly [number, string | null])[]) =>
  createLessonNote(rows.map(([number, day]) => ({ number, date: day, topic: '' })));

describe('buildLessonPlan mit Kalender', () => {
  it('zählt von einem gemeinsamen Tag aus und nennt Uhrzeit und Raum', () => {
    const result = plan(
      ['Skripte/01_Hut.pdf', 'Skripte/02_Stiel.pdf', 'Vorlesungen/2. Vorlesung 03.11.2026.md'],
      dates(['2026-10-27', '2026-11-03', '2026-11-10', '2026-11-17']),
    );
    expect(days(result)).toEqual([
      [1, '2026-10-27'],
      [2, '2026-11-03'],
      [3, '2026-11-10'],
      [4, '2026-11-17'],
    ]);
    expect(result?.lessons.map(({ state }) => state)).toEqual(['past', 'past', 'past', 'future']);
    expect(result?.lessons[0]?.time?.location).toBe('Raum 3');
    expect(loose(result)).toEqual([]);
  });

  it('ordnet eine Datei mit Tag, aber ohne Nummer über den Kalender ein', () => {
    const result = plan(
      ['Vorlesungen/1. Vorlesung 27.10.2026.md', 'Vorlesungen/Pilzkunde 3.11.2026.srt'],
      dates(['2026-10-27', '2026-11-03']),
    );
    expect(result?.unplaced).toEqual([]);
    expect(result?.lessons[1]?.files.notes).toHaveLength(1);
  });

  it('zählt ohne Anhaltspunkt nur, wenn der Kalender den Anfang enthält', () => {
    const calendar = dates(['2026-11-10', '2026-11-17']);
    expect(days(plan([], calendar))).toEqual([
      [1, '2026-11-10'],
      [2, '2026-11-17'],
    ]);
    const cut = plan([], { ...calendar, hasStart: false });
    expect(days(cut)).toEqual([]);
    expect(loose(cut)).toEqual([
      [null, '2026-11-10'],
      [null, '2026-11-17'],
    ]);
    // Übernehmen darf man die Zählung trotzdem.
    expect(cut?.calendar?.pending.rows.map(({ number }) => number)).toEqual([1, 2]);
  });

  it('gibt Kapiteln keine Tage, wenn es mehr davon gibt als Vorlesungen', () => {
    const chapters = ['1_Hut', '2_Stiel', '3_Myzel'].map((name) => `Skripte/${name}.pdf`);
    const result = plan(chapters, dates(['2026-11-10', '2026-11-17']));
    expect(days(result)).toEqual([
      [1, null],
      [2, null],
      [3, null],
    ]);
    expect(loose(result)).toHaveLength(2);
    expect(result?.calendar?.pending.rows).toEqual([]);
  });

  it('zählt zwei Vorlesungen am selben Tag einzeln', () => {
    const lessons = [date('2026-11-10', 8), date('2026-11-10', 12), date('2026-11-17')];
    const result = plan(['Vorlesungen/1. Vorlesung 10.11.2026.md'], dates([], { lessons }));
    expect(days(result)).toEqual([
      [1, '2026-11-10'],
      [2, '2026-11-10'],
      [3, '2026-11-17'],
    ]);
    expect(result?.lessons[1]?.time?.start).toBe(lessons[1]!.start);
  });

  it('lässt „Termine“ bei einer verlegten Vorlesung den Vorrang', () => {
    const text = note([1, '2026-11-03'], [2, '2026-11-10'], [3, '2026-11-17']);
    const result = plan([], dates(['2026-11-03', '2026-11-17', '2026-11-24']), text);
    expect(days(result)).toEqual([
      [1, '2026-11-03'],
      [2, '2026-11-10'],
      [3, '2026-11-17'],
    ]);
    expect(result?.lessons[1]?.time).toBeNull();
    expect(loose(result)).toEqual([[2, '2026-11-24']]);
    expect(result?.calendar?.pending.rows).toEqual([{ number: 2, date: '2026-11-24' }]);
  });

  it('lässt die Nummer offen, wenn die Anzahl zwischen zwei Ankern nicht passt', () => {
    const result = plan(
      ['Vorlesungen/1. Vorlesung 27.10.2026.md', 'Vorlesungen/2. Vorlesung 10.11.2026.md'],
      dates(['2026-10-27', '2026-11-03', '2026-11-10', '2026-11-17']),
    );
    expect(days(result)).toEqual([
      [1, '2026-10-27'],
      [2, '2026-11-10'],
      [3, '2026-11-17'],
    ]);
    expect(loose(result)).toEqual([[null, '2026-11-03']]);
  });

  it('nimmt die nächste Klausur, wenn „Termine“ keine nennt', () => {
    const calendar = dates([], { exams: [date('2026-07-01'), date('2027-02-01')] });
    expect(plan([], calendar)?.exam).toBe('2027-02-01');
    const noted = plan([], calendar, '---\nklausur: 02.02.2027\n---\n');
    expect(noted?.exam).toBe('2027-02-02');
    expect(noted?.calendar?.exam?.day).toBe('2027-02-01');
    expect(noted?.calendar?.pending.exam).toBe('2027-02-01');
  });
});

describe('setLessonDates', () => {
  it('trägt Tage und Klausur ein und lässt den Rest stehen', () => {
    const text = [
      '---',
      'tags: [uni]',
      'klausur:',
      '---',
      'Dienstags im Waldhaus.',
      '',
      '| Termin | Thema | Datum |',
      '| --- | --- | :-: |',
      '| 1 | Hut | 03.11.2026 |',
      '| 3 | Myzel |  |',
      '',
      'Danach geht es weiter.',
    ].join('\n');
    const next = setLessonDates(text, {
      rows: [
        { number: 2, date: '2026-11-10' },
        { number: 3, date: '2026-11-17' },
      ],
      exam: '2027-02-01',
    });
    expect(next).toBe(
      text
        .replace('klausur:', 'klausur: 2027-02-01')
        .replace('| 3 | Myzel |  |', '| 2 |  | 10.11.2026 |\n| 3 | Myzel | 17.11.2026 |'),
    );
  });

  it('legt an, was fehlt', () => {
    const next = setLessonDates('Text\r\n', {
      rows: [{ number: 1, date: '2026-11-10' }],
      exam: '2027-02-01',
    });
    expect(next.replaceAll('\r\n', '')).not.toContain('\n');
    expect(parseLessonNote(next)).toMatchObject({
      exam: '2027-02-01',
      rows: [{ number: 1, date: '2026-11-10' }],
    });
    const column = setLessonDates('| Termin |\n| --- |\n| 1 |', {
      rows: [{ number: 1, date: '2026-11-10' }],
      exam: null,
    });
    expect(column).toBe('| Termin | Datum |\n| --- | --- |\n| 1 | 10.11.2026 |');
  });
});
