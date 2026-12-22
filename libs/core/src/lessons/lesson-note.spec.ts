import { describe, expect, it } from 'vitest';
import { assignInLessonNote, createLessonNote, parseLessonNote } from './lesson-note';

const NOTE = `---
klausur: 11.02.2027
---

# Termine

Dienstags im Waldhaus.

| Termin | Datum | Thema | Skript |
| --- | --- | --- | --- |
| 1 | 20.10.2026 | Einführung | [[Leitfaden.pdf\\|Leitfaden]], [[Karte.pdf]] |
| 3 | 2026-11-03 | Myzel |  |
| – |  |  | [[Handbuch.pdf]] |

Danach geht es weiter.
`;
const is = (name: string) => (link: string) => link === name;

describe('parseLessonNote', () => {
  it('liest Termine, Links und den Tag der Klausur', () => {
    const { rows, exam } = parseLessonNote(NOTE);
    expect(exam).toBe('2027-02-11');
    expect(rows.map(({ number, date, topic }) => [number, date, topic])).toEqual([
      [1, '2026-10-20', 'Einführung'],
      [3, '2026-11-03', 'Myzel'],
      [null, null, ''],
    ]);
    expect(rows[0]?.links.script).toEqual(['Leitfaden.pdf', 'Karte.pdf']);
    expect(rows[2]?.links.script).toEqual(['Handbuch.pdf']);
  });

  it('übergeht andere Tabellen und Zeilen ohne Nummer', () => {
    const text =
      '| Name | Wert |\n| --- | --- |\n| 1 | 2 |\n\n| Nr. | Thema |\n|---|---|\n| x | y |';
    expect(parseLessonNote(text)).toEqual({ rows: [], exam: null });
  });
});

describe('createLessonNote', () => {
  it('schreibt eine Notiz, die sich genauso wieder lesen lässt', () => {
    const rows = [
      { number: 1, date: '2026-10-20', topic: 'Hüte | Stiele' },
      { number: 2, date: null, topic: '' },
    ];
    expect(parseLessonNote(createLessonNote(rows)).rows).toMatchObject(rows);
  });
});

describe('assignInLessonNote', () => {
  it('verschiebt eine Datei und lässt den Rest der Notiz stehen', () => {
    const next = assignInLessonNote(
      NOTE,
      { number: 3, kind: 'script' },
      'Karte.pdf',
      is('Karte.pdf'),
    );
    const { rows } = parseLessonNote(next);
    expect(rows[0]?.links.script).toEqual(['Leitfaden.pdf']);
    expect(rows[1]?.links.script).toEqual(['Karte.pdf']);
    expect(next.startsWith(NOTE.slice(0, NOTE.indexOf('| Termin')))).toBe(true);
    expect(next.endsWith('\n\nDanach geht es weiter.\n')).toBe(true);
  });

  it('ergänzt fehlende Spalten und Zeilen an ihrem Platz', () => {
    const next = assignInLessonNote(NOTE, { number: 2, kind: 'exercise' }, 'Blatt', is('Blatt'));
    const { rows } = parseLessonNote(next);
    expect(rows.map(({ number }) => number)).toEqual([1, 2, 3, null]);
    expect(rows[1]?.links.exercise).toEqual(['Blatt']);
  });

  it('nimmt den Eintrag heraus, und mit ihm die leere Zeile ohne Termin', () => {
    const next = assignInLessonNote(NOTE, null, 'Handbuch.pdf', is('Handbuch.pdf'));
    expect(parseLessonNote(next).rows.map(({ number }) => number)).toEqual([1, 3]);
  });

  it('hängt die Tabelle an eine Notiz ohne an', () => {
    const next = assignInLessonNote('# Notizen', { number: 1, kind: 'notes' }, 'A', is('A'));
    expect(next.startsWith('# Notizen\n\n| Termin')).toBe(true);
    expect(parseLessonNote(next).rows[0]?.links.notes).toEqual(['A']);
  });

  it('behält Windows-Zeilenenden', () => {
    const next = assignInLessonNote(
      NOTE.replaceAll('\n', '\r\n'),
      { number: 1, kind: 'notes' },
      'A',
      is('A'),
    );
    expect(next.replaceAll('\r\n', '')).not.toContain('\n');
  });
});
