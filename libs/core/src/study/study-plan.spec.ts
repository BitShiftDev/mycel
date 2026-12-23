import { describe, expect, it } from 'vitest';
import { deckPaths, isDeckPath, isStudyPlanPath, isStudyTask, parseStudyPlan } from './study-plan';

describe('parseStudyPlan', () => {
  it('liest Tag, Dauer und Inhalt einer Einheit', () => {
    const line =
      '- [ ] **2026-12-23 (Mi) · 70 min** — Termin 04 neu: [[Abruffragen 04|Abruffragen]] komplett';
    const text = `# Plan\n\n${line}\n`;
    const [unit, ...others] = parseStudyPlan(text);
    expect(others).toEqual([]);
    expect(unit).toMatchObject({
      day: '2026-12-23',
      minutes: 70,
      detail: '',
      content: 'Termin 04 neu: [[Abruffragen 04|Abruffragen]] komplett',
      isDone: false,
    });
    expect(text.slice(unit!.from, unit!.to)).toBe(line);
  });

  it.each([
    ['**2026-12-22 (Di) · 65 min, tagsüber (abends IT)** — X', 65, 'tagsüber (abends IT)'],
    ['**2026-12-29 (Di) · 110 min + 20 min** — X', 130, ''],
    ['**2026-12-29 · 1,5 h** — X', 90, ''],
    ['**2026-12-29** — X', null, ''],
    ['29.12.2026, 45 min — X', 45, ''],
    ['**2026-12-29 (Tue) · 1.5 hours** — X', 90, ''],
    ['**2026-12-24, Thursday · 45 minutes** — X', 45, ''],
  ])('versteht %s', (task, minutes, detail) => {
    expect(parseStudyPlan(`- [ ] ${task}`)).toMatchObject([{ minutes, detail, content: 'X' }]);
  });

  it('erkennt erledigte Einheiten und behält die Stellen bei Windows-Zeilenenden', () => {
    const text = '- [x] **2026-12-01 · 5 min** — A\r\n  - [ ] **2026-12-02 · 5 min** — B\r\n';
    const units = parseStudyPlan(text);
    expect(units.map(({ isDone }) => isDone)).toEqual([true, false]);
    expect(text.slice(units[1]!.from, units[1]!.to)).toBe('- [ ] **2026-12-02 · 5 min** — B');
  });

  it('lässt freie Tage, andere Aufgaben und unmögliche Daten aus', () => {
    const text = [
      '- **2026-12-24 (Do)** — frei',
      '- [ ] Sprechstunde am 2026-12-24 vereinbaren',
      '- [ ] **2026-02-31 · 5 min** — gibt es nicht',
    ].join('\n');
    expect(parseStudyPlan(text)).toEqual([]);
  });
});

it('trennt Einheiten von anderen Aufgaben', () => {
  expect(isStudyTask('2026-12-23 (Mi) · 70 min — Termin 04')).toBe(true);
  expect(isStudyTask('Lernplan anpassen')).toBe(false);
});

it('findet Lernpläne außerhalb des Archivs', () => {
  expect(isStudyPlanPath('IT/Klausur/Lernplan IT.md')).toBe(true);
  expect(isStudyPlanPath('Lernplan.md')).toBe(true);
  expect(isStudyPlanPath('IT/_Archiv/Lernplan IT.md')).toBe(false);
  expect(isStudyPlanPath('IT/Lernplanung.md')).toBe(false);
  expect(isStudyPlanPath('IT/Mein Lernplan.md')).toBe(false);
  expect(isStudyPlanPath('IT/Exam/Study plan IT.md')).toBe(true);
  expect(isStudyPlanPath('IT/Archive/Study plan IT.md')).toBe(false);
  expect(isStudyPlanPath('IT/Study planning.md')).toBe(false);
});

it('findet Karteikarten nach Name und Ordner', () => {
  expect(isDeckPath('IT/Karteikarten V1-V4.csv')).toBe(true);
  expect(isDeckPath('IT/Karteikarten/Termin 01.md')).toBe(true);
  expect(isDeckPath('IT/Karteikarten/Alt/Termin 01.md')).toBe(false);
  expect(isDeckPath('_Archiv/Karteikarten 1.md')).toBe(false);
  expect(isDeckPath('IT/Karteikasten.html')).toBe(false);
  expect(isDeckPath('IT/Flashcards 1.csv')).toBe(true);
  expect(isDeckPath('IT/Flashcards/Session 01.md')).toBe(true);
  expect(isDeckPath('Archive/Flashcards 1.md')).toBe(false);
});

it('nimmt neben einer Notiz ihr CSV nicht noch einmal', () => {
  expect(
    deckPaths(['Karteikarten 1.md', 'Karteikarten 1.csv', 'Karteikarten 2.csv', 'Notiz.md']),
  ).toEqual(['Karteikarten 1.md', 'Karteikarten 2.csv']);
});
