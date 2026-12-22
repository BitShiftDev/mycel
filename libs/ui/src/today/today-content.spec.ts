import type { FilingModule, LessonPlan } from '@mycel/core/lessons';
import {
  dayHeading,
  daysUntil,
  lastLines,
  lessonDay,
  nextExams,
  nextLessons,
  plannedModules,
  withThought,
} from './today-content';

const TODAY = '2026-12-02';

function module(name: string, days: readonly (string | null)[], exam: string | null = null) {
  const lessons = days.map((date, index) => ({ number: index + 1, date, topic: '', files: {} }));
  const plan = { lessons, exam } as unknown as LessonPlan;
  return { path: `Uni/${name}`, name, plan, files: [], subfolders: [] } as FilingModule;
}

describe('nextLessons', () => {
  it('nennt alle Vorlesungen am nächsten Tag und zählt heute mit', () => {
    const modules = plannedModules([
      module('Pilzkunde', ['2026-11-25', '2026-12-02', '2026-12-09']),
      module('Botanik', ['2026-12-02']),
      module('Chemie', ['2026-12-03', null]),
      { ...module('Ohne', []), plan: null },
    ]);
    const found = nextLessons(modules, TODAY);
    expect(found.map(({ module: { name }, lesson }) => [name, lesson?.number])).toEqual([
      ['Pilzkunde', 2],
      ['Botanik', 1],
    ]);
    expect(nextLessons(modules, '2026-12-10')).toEqual([]);
  });
});

describe('nextExams', () => {
  it('lässt vergangene weg und sortiert nach Datum', () => {
    const modules = plannedModules([
      module('Spät', [], '2027-02-11'),
      module('Früh', [], '2027-02-09'),
      module('Vorbei', [], '2026-07-01'),
      module('Offen', []),
    ]);
    expect(nextExams(modules, TODAY).map(({ module: { name } }) => name)).toEqual(['Früh', 'Spät']);
  });
});

it('nennt Tage in Worten', () => {
  expect(dayHeading(TODAY)).toBe('Mittwoch, 2. Dezember');
  expect(daysUntil(TODAY, TODAY)).toBe('heute');
  expect(daysUntil('2026-12-03', TODAY)).toBe('morgen');
  expect(daysUntil('2027-02-09', TODAY)).toBe('in 69 Tagen');
  expect(lessonDay('2026-12-03', TODAY)).toBe('Morgen');
  expect(lessonDay('2026-12-09', TODAY)).toBe('Mi., 9. Dez.');
});

describe('lastLines', () => {
  it('zeigt die letzten Zeilen ohne Kopf, Überschriften und Aufgaben', () => {
    const text =
      '---\ntags: [tag]\n---\n# Heute\n\nEin **Satz**.\n- [ ] Aufgabe\n- [[Myzel|Pilz]]\n> Zitat\n';
    expect(lastLines(text, 5)).toEqual(['Ein Satz.', 'Pilz', 'Zitat']);
    expect(lastLines(text, 1)).toEqual(['Zitat']);
    expect(lastLines('', 5)).toEqual([]);
  });
});

describe('withThought', () => {
  it('hängt einen Listenpunkt an und setzt eine Liste fort', () => {
    expect(withThought('', ' Sporen  säen ')).toBe('- Sporen säen\n');
    expect(withThought('# Heute\n', 'neu')).toBe('# Heute\n\n- neu\n');
    expect(withThought('Text\n\n- alt\n\n', 'neu')).toBe('Text\n\n- alt\n- neu\n');
  });
});
