import { describe, expect, it } from 'vitest';
import {
  isMaterialFolder,
  namePattern,
  parseDay,
  readMaterialName,
  topicOf,
  type MaterialFile,
} from './material-name';

/** Eine Datei aus ihrem Pfad im Ordner der Seite. */
function file(path: string): MaterialFile {
  const parts = path.split('/');
  const name = parts.pop()!;
  const dot = name.lastIndexOf('.');
  return { path, basename: name.slice(0, dot), extension: name.slice(dot + 1), folders: parts };
}
const numberOf = (path: string) => readMaterialName(file(path)).number;

describe('readMaterialName', () => {
  it.each([
    ['Skripte/Pilzkunde_04.pdf', 'script', 4],
    ['Vorlesungen/3. Vorlesung 03.11.2026.md', 'notes', 3],
    ['Zusammenfassungen/Pilzkunde_04_zusammenfassung.md', 'summary', 4],
    ['Übungen/Übungsblatt 2.pdf', 'exercise', 2],
    ['Mitschrift 7 Giftpilze.md', 'notes', 7],
    ['Vorlesung 5.pdf', 'script', 5],
    ['Vorlesung 5.md', 'notes', 5],
    ['Skripte/Pilzkunde_04_Sporen.pdf', 'script', 4],
    ['Skript II.pdf', 'script', 2],
  ])('liest Art und Nummer aus „%s“', (path, kind, number) => {
    expect(readMaterialName(file(path))).toMatchObject({ kind, number });
  });

  it('liest den Tag und hält ihn nicht für die Nummer', () => {
    expect(readMaterialName(file('Vorlesungen/Mitschrift 20.10.2026.md'))).toEqual({
      kind: 'notes',
      number: null,
      date: '2026-10-20',
    });
    expect(readMaterialName(file('Vorlesungen/2026-10-27 Mitschrift 2.md'))).toMatchObject({
      number: 2,
      date: '2026-10-27',
    });
  });

  it('zählt Aufgaben, Bereiche, Versionen und Buchnummern nicht als Termin', () => {
    expect(numberOf('Übungen/Aufgabe 12.pdf')).toBeNull();
    expect(numberOf('Skripte/Termin 1-4.pdf')).toBeNull();
    expect(numberOf('Skripte/Leitfaden v2.pdf')).toBeNull();
    expect(numberOf('Skripte/978-3-000-00000-4.pdf')).toBeNull();
    expect(numberOf('Skripte/Skript 2026.pdf')).toBeNull();
    expect(numberOf('Skripte/PK-021-Sporen.pdf')).toBeNull();
    expect(numberOf('Skripte/Die 7 Wälder.pdf')).toBeNull();
  });

  it('lässt andere Ordner und Bilder aus', () => {
    expect(readMaterialName(file('Klausur/Übung 3.pdf')).kind).toBeNull();
    expect(readMaterialName(file('Skripte/Skript 3.png')).kind).toBeNull();
    expect(readMaterialName(file('Modulhandbuch.pdf')).kind).toBeNull();
  });

  it('versteht zerlegte Umlaute, wie macOS sie schreibt', () => {
    const path = 'Übungen/Übung 3.pdf'.normalize('NFD');
    expect(readMaterialName(file(path))).toMatchObject({ kind: 'exercise', number: 3 });
  });
});

describe('isMaterialFolder', () => {
  it('erkennt Ordner für Unterlagen am Namen', () => {
    expect(['Skripte', 'Vorlesungen', 'Übungen'].every(isMaterialFolder)).toBe(true);
    expect(['Klausur', 'Pilzkunde', '_Archiv'].some(isMaterialFolder)).toBe(false);
  });
});

describe('parseDay', () => {
  it('liest beide Schreibweisen und weist Tage zurück, die es nicht gibt', () => {
    expect(parseDay('Di, 04.09.2026')).toBe('2026-09-04');
    expect(parseDay('2026-09-04')).toBe('2026-09-04');
    expect(parseDay('31.02.2026')).toBeNull();
    expect(parseDay('')).toBeNull();
  });
});

describe('namePattern', () => {
  it('ersetzt Nummer und Tag durch Platzhalter', () => {
    expect(namePattern('3. Vorlesung 03.11.2026')).toEqual({
      pattern: '{n}. Vorlesung {d}',
      digits: 1,
      paddedDate: true,
    });
    expect(namePattern('Mitschrift 03')).toMatchObject({ pattern: 'Mitschrift {n}', digits: 2 });
    expect(namePattern('Gedanken')).toBeNull();
  });
});

describe('topicOf', () => {
  it('lässt Nummer, Tag, Art und Fach weg', () => {
    expect(topicOf('Pilzkunde_04_Sporen_und_Verbreitung', 'Pilzkunde')).toBe(
      'Sporen und Verbreitung',
    );
    expect(topicOf('PK-04-Sporen', 'Pilzkunde')).toBe('PK Sporen');
    expect(topicOf('3. Vorlesung 03.11.2026', 'Pilzkunde')).toBe('');
  });
});
