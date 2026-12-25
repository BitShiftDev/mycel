import { loadLanguage, PROFILE_TEMPLATES, useProfile } from '@mycel/i18n';
import { afterEach, describe, expect, it } from 'vitest';
import { parseCalendar } from './calendar';
import {
  groupKey,
  isCompleteRule,
  matchesRule,
  subjectDecider,
  type SubjectRule,
  type SubjectText,
} from './subject-rules';
import { readSubject } from './subjects';

const event = (title: string, more: Partial<SubjectText> = {}): SubjectText => ({
  title,
  description: '',
  location: '',
  categories: [],
  calendar: 'Kalender/Uni.ics',
  ...more,
});
const rule = (more: Partial<SubjectRule>): SubjectRule => ({
  calendar: null,
  where: 'title',
  text: '',
  ...more,
});

afterEach(() => loadLanguage('de'));

describe('subjectDecider', () => {
  it('ordnet Titel mit Kursnummern zu, die jede Woche anders lauten', () => {
    const decide = subjectDecider(
      [],
      [rule({ text: 'bio-204', folder: 'Pilze' }), rule({ text: 'Quiz', kind: 'exam' })],
    );
    expect(decide(event('BIO-204: Week 3, Spores'))).toEqual({ folder: 'Pilze', kind: 'lesson' });
    expect(decide(event('BIO-204  Quiz 1'))).toEqual({ folder: 'Pilze', kind: 'exam' });
    expect(decide(event('MAT-101'))).toEqual({ folder: undefined, kind: 'lesson' });
  });

  it('findet den Kurs auch in Schlagwörtern, Ort und Beschreibung', () => {
    const [due] = parseCalendar(
      [
        'BEGIN:VCALENDAR',
        'BEGIN:VEVENT',
        'UID:1',
        'DTSTART:20270111T220000Z',
        'SUMMARY:Hausaufgabe 3 ist fällig',
        String.raw`CATEGORIES:Pilze\, Grundkurs,WS26`,
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n'),
    ).occurrences(new Date(2027, 0, 1), new Date(2027, 1, 1));
    expect(due!.categories).toEqual(['Pilze, Grundkurs', 'WS26']);
    const decide = subjectDecider(
      [],
      [
        rule({ where: 'anywhere', text: 'pilze, grundkurs', folder: 'Uni/Pilze' }),
        rule({ text: 'ist fällig', kind: 'submission' }),
      ],
    );
    const found = decide({ ...due!, calendar: 'Kalender/Kurse.ics' });
    expect(found).toEqual({ folder: 'Uni/Pilze', kind: 'submission' });
    expect(matchesRule(rule({ text: 'Grundkurs' }), { ...due!, calendar: '' })).toBe(false);
  });

  it('nimmt einen ganzen Kalender für ein Fach', () => {
    const all = rule({ calendar: 'Kalender/Pilze.ics', where: 'every', folder: 'Pilze' });
    const decide = subjectDecider([], [all]);
    expect(decide(event('Vorlesung', { calendar: 'Kalender/Pilze.ics' })).folder).toBe('Pilze');
    expect(decide(event('Vorlesung')).folder).toBeUndefined();
  });

  it('lässt das Genauere vorgehen, je für Ordner und Art', () => {
    const decide = subjectDecider(
      [
        { title: 'Pilzkunde Exkursion', folder: null },
        { title: 'Pilzkunde Labor', kind: 'other' },
      ],
      [
        rule({ text: 'Pilzkunde II', folder: 'Zwei' }),
        rule({ text: 'Pilzkunde', folder: 'Eins', kind: 'lesson' }),
        rule({ where: 'every', folder: 'Rest' }),
      ],
    );
    expect(decide(event('Pilzkunde II'))).toEqual({ folder: 'Zwei', kind: 'lesson' });
    expect(decide(event('Pilzkunde Klausur'))).toEqual({ folder: 'Eins', kind: 'lesson' });
    expect(decide(event('Pilzkunde Exkursion')).folder).toBeNull();
    expect(decide(event('Pilzkunde Labor'))).toEqual({ folder: 'Eins', kind: 'other' });
    expect(decide(event('Mensa')).folder).toBe('Rest');
  });
});

it('fasst Termine eines Fachs zusammen, auch wenn der Titel nur die Art nennt', () => {
  expect(groupKey(event('Lecture: BIO-204'))).toBe(groupKey(event('BIO-204 Final Exam')));
  expect(groupKey(event('Klausur'))).toBe('klausur');
  expect(groupKey(event('…'))).toBe('');
});

it('verlangt von einer Regel eine Bedingung und eine Folge', () => {
  expect(isCompleteRule(rule({ text: ' ', folder: 'Pilze' }))).toBe(false);
  expect(isCompleteRule(rule({ text: 'Pilze' }))).toBe(false);
  expect(isCompleteRule(rule({ text: 'Pilze', folder: null }))).toBe(true);
  expect(isCompleteRule(rule({ where: 'every', kind: 'exam' }))).toBe(true);
});

describe('Profil „Arbeit“', () => {
  it('liest Besprechungen und Fristen aus dem Titel', async () => {
    await useProfile(PROFILE_TEMPLATES.work);
    const read = (title: string) => {
      const { subject, kind } = readSubject({ title, description: '' });
      return [subject, kind];
    };
    expect(read('Besprechung Website')).toEqual(['Website', 'lesson']);
    expect(read('Jour fixe: Website')).toEqual(['Website', 'lesson']);
    expect(read('Meeting for Website')).toEqual(['Website', 'lesson']);
    expect(read('Website Frist')).toEqual(['Website', 'exam']);
    expect(read('Angebotsfrist Website')).toEqual(['Website', 'exam']);
    expect(read('Website Abgabefrist')).toEqual(['Website', 'submission']);
    expect(read('Deadline Website')).toEqual(['Website', 'submission']);
  });

  it('behält Zuordnungen beim Wechsel in beide Richtungen', async () => {
    const meeting = event('Besprechung Website');
    const folderIn = (title: string) =>
      subjectDecider([{ title, folder: 'A' }], [])(meeting).folder;
    // So speichern „Studium“ und „Arbeit“ denselben Termin.
    expect(folderIn('Besprechung Website')).toBe('A');
    expect(folderIn('Website')).toBe('A');
    await useProfile(PROFILE_TEMPLATES.work);
    expect(folderIn('Besprechung Website')).toBe('A');
    expect(folderIn('Website')).toBe('A');
    const both = subjectDecider(
      [
        { title: 'Besprechung Website', folder: 'alt' },
        { title: 'Website', folder: 'neu' },
      ],
      [],
    );
    expect(both(meeting).folder).toBe('neu');
  });
});
