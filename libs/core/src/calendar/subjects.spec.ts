import { describe, expect, it } from 'vitest';
import { matchFolder, readSubject, subjectKey } from './subjects';

const read = (title: string, description = '') => {
  const { subject, kind } = readSubject({ title, description });
  return [subject, kind];
};

describe('readSubject', () => {
  it('trennt das Fach von Zusätzen wie „Klausur“', () => {
    expect(read('Pilzkunde & Moose', 'Dr. Morchel\nVorlesung\n2026 WS')).toEqual([
      'Pilzkunde & Moose',
      'lesson',
    ]);
    expect(read('Pilzkunde Klausur', 'Dr. Morchel\nPrüfung')).toEqual(['Pilzkunde', 'exam']);
    expect(read('Pilzkunde schriftliche Abgabe', 'Dr. Morchel\nPrüfung')).toEqual([
      'Pilzkunde',
      'submission',
    ]);
    expect(read('Klausur: Pilzkunde')).toEqual(['Pilzkunde', 'exam']);
    expect(read('Pilzkunde (Prüfung)')).toEqual(['Pilzkunde', 'exam']);
    expect(read('Klausur')).toEqual(['', 'exam']);
    expect(read('VL: Pilzkunde')).toEqual(['Pilzkunde', 'lesson']);
    expect(read('Pilzkunde (Vorlesung)', 'Prüfung')).toEqual(['Pilzkunde', 'exam']);
    expect(read('BIO-204 Lecture')).toEqual(['BIO-204', 'lesson']);
    expect(read('BIO-204 – Final Exam')).toEqual(['BIO-204', 'exam']);
    expect(read('Pilzkunde Nachklausur')).toEqual(['Pilzkunde', 'exam']);
    expect(read('Abgabefrist: Pilzkunde')).toEqual(['Pilzkunde', 'submission']);
  });

  it('erkennt eine Prüfung an der Beschreibung, aber nicht an einem Wort darin', () => {
    expect(read('Pilzkunde', 'Dr. Morchel\nPrüfung')).toEqual(['Pilzkunde', 'exam']);
    expect(read('Pilzkunde', 'Vorbereitung auf die Klausur')).toEqual(['Pilzkunde', 'lesson']);
    expect(read('Klausurvorbereitung Pilzkunde')[1]).toBe('lesson');
    expect(read('Letzte Aufgabe')[1]).toBe('lesson');
  });
});

it('vergleicht Fächer ohne Schreibweise und Bindewörter', () => {
  expect(subjectKey('Moose & Flechten')).toBe(subjectKey('Moose und  Flechten'));
  expect(subjectKey('Pilzkunde 1')).not.toBe(subjectKey('Pilzkunde 2'));
});

describe('matchFolder', () => {
  const folders = [
    'Pilzkunde und Moose',
    'Waldwirtschaft und IT Recht',
    'Sporenmanagement und Automatisierung',
    'Botanik 1',
    'Botanik 2',
    'Methoden der Pilzkunde',
  ].map((name) => ({ name }));
  const best = (subject: string) => matchFolder(subject, folders).best?.name ?? null;

  it('findet den Ordner trotz anderer Schreibweise', () => {
    expect(best('Pilzkunde & Moose')).toBe('Pilzkunde und Moose');
    expect(best('Waldwirtschafts- und IT-Recht')).toBe('Waldwirtschaft und IT Recht');
    expect(best('Sporenmanagement und -automatisierung')).toBe(
      'Sporenmanagement und Automatisierung',
    );
    expect(best('Botanik 2')).toBe('Botanik 2');
  });

  it('rät nicht', () => {
    expect(matchFolder('Zahnarzt', folders)).toEqual({ isKnown: false, best: null });
    expect(best('Botanik')).toBeNull();
    // Wer ein Fach wiederholt, hat zwei Ordner dafür.
    const twice = [{ name: 'Pilzkunde' }, { name: 'Pilzkunde' }];
    expect(matchFolder('Pilzkunde', twice)).toEqual({ isKnown: true, best: null });
  });
});
