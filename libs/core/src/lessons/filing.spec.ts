import { loadLanguage, PROFILE_TEMPLATES, useProfile } from '@mycel/i18n';
import { describe, expect, it } from 'vitest';
import { prepareFiling, type FilingFolder, type FilingModule } from './filing';
import { parseLessonNote } from './lesson-note';
import { buildLessonPlan } from './lesson-plan';
import type { MaterialFile } from './material-name';

function file(path: string): MaterialFile {
  const parts = path.split('/');
  return { path, ...split(parts.pop()!), folders: parts };
}

function split(name: string): { basename: string; extension: string } {
  const dot = name.lastIndexOf('.');
  return { basename: name.slice(0, dot), extension: name.slice(dot + 1) };
}

function moduleOf(
  path: string,
  paths: readonly string[],
  { note = null, empty = [] }: { note?: string | null; empty?: readonly string[] } = {},
): FilingModule {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const files = paths.map(file);
  return {
    path,
    name,
    files,
    subfolders: [
      ...new Set([...files.flatMap(({ folders }) => folders.slice(0, 1)), ...empty]),
    ].sort(),
    plan: buildLessonPlan({
      folderName: name,
      files,
      note: note === null ? null : parseLessonNote(note),
      resolve: () => null,
      today: '2026-11-10',
    }),
  };
}

function folder(path: string, names: readonly string[]): FilingFolder {
  return { path, name: path.slice(path.lastIndexOf('/') + 1), files: names.map(split) };
}

const PILZKUNDE = moduleOf(
  'Uni/Pilzkunde',
  [
    'Skripte/Pilzkunde_01_Einführung.pdf',
    'Skripte/Pilzkunde_02_Aufbau.pdf',
    'Skripte/Pilzkunde_03_Myzel.pdf',
    'Skripte/Pilzkunde_04_Mykorrhiza.pdf',
    'Vorlesungen/1. Vorlesung 20.10.2026.md',
    'Vorlesungen/3. Vorlesung 03.11.2026.md',
    'Klausur/Lernzettel Hut.md',
    'Klausur/Lernzettel Stiel.md',
  ],
  { empty: ['Übungen', '_Archiv'] },
);
const BODENKUNDE = moduleOf('Uni/Bodenkunde', [
  'Skripte/01_BOK_Horizonte.pdf',
  'Skripte/02_BOK_Humus.pdf',
  'Skripte/03_BOK_Tonminerale.pdf',
]);

function suggest(
  name: string,
  modules: readonly FilingModule[] = [PILZKUNDE, BODENKUNDE],
  folders: readonly FilingFolder[] = [],
) {
  return prepareFiling({ modules, folders })(split(name));
}

/** Das Wichtigste in einer Zeile: Ordner, Termin, Art und ob `Termine.md` helfen muss. */
function short(...args: Parameters<typeof suggest>): string | null {
  const found = suggest(...args);
  if (!found) return null;
  const { folder: path, number, kind, needsEntry } = found;
  return [path, number ?? '-', kind ?? '-', ...(needsEntry ? ['Eintrag'] : [])].join(' ');
}

describe('prepareFiling', () => {
  it('erkennt Fach, Termin und Art am Namen', () => {
    expect(suggest('Pilzkunde_05_Sporen.pdf')).toEqual({
      folder: 'Uni/Pilzkunde/Skripte',
      module: 'Uni/Pilzkunde',
      kind: 'script',
      number: 5,
      needsEntry: false,
      reasons: ['„Pilzkunde“ passt zum Dateinamen.'],
    });
    expect(short('PILZKUNDE_05.PDF')).toBe('Uni/Pilzkunde/Skripte 5 script');
    expect(short('Übungsblatt 2 Pilzkunde.pdf')).toBe('Uni/Pilzkunde/Übungen 2 exercise');
  });

  it('erkennt ein Fach an seinem Kürzel und an gleich gebauten Namen', () => {
    expect(suggest('04_BOK_Erosion.pdf')).toMatchObject({
      folder: 'Uni/Bodenkunde/Skripte',
      number: 4,
    });
    expect(short('4. Vorlesung 10.11.2026.md')).toBe('Uni/Pilzkunde/Vorlesungen 4 notes');
  });

  it('findet den Termin über das Thema und trägt ihn ein, wenn der Name ihn nicht sagt', () => {
    const found = suggest('Uebungsblatt_Mykorrhiza.pdf')!;
    expect(found).toMatchObject({ folder: 'Uni/Pilzkunde/Übungen', number: 4, needsEntry: true });
    expect(found.reasons).toEqual(['„Mykorrhiza“ ist das Thema von Termin 4.']);
    // In einem Wiki-Link ginge der Name nicht, also auch nicht in „Termine“.
    expect(short('Uebungsblatt_Mykorrhiza [neu].pdf')).toBe('Uni/Pilzkunde/Übungen - exercise');
  });

  it('kennt den Ordner für eine ausgeblendete Spalte, trägt dort aber nichts ein', async () => {
    const { study } = PROFILE_TEMPLATES;
    await useProfile({ ...study, id: 'a', hidden: { exercise: true } });
    try {
      expect(short('Uebungsblatt_Mykorrhiza.pdf')).toBe('Uni/Pilzkunde/Übungen - exercise');
      expect(short('Pilzkunde_05_Sporen.pdf')).toBe('Uni/Pilzkunde/Skripte 5 script');
    } finally {
      await loadLanguage('de');
    }
  });

  it('nutzt ein Datum nur zusammen mit der Art der Datei', () => {
    const found = suggest('Mitschrift 2026-11-03.md')!;
    expect(found).toMatchObject({ folder: 'Uni/Pilzkunde/Vorlesungen', number: 3 });
    expect(found.reasons).toEqual(['Der 03.11.2026 ist der Tag von Termin 3.']);
    expect(suggest('Scan_2026-11-03.pdf')).toBeNull();
  });

  it('legt Dateien ohne Termin dorthin, wo ähnliche liegen', () => {
    expect(short('Probeklausur Pilzkunde.pdf')).toBe('Uni/Pilzkunde/Klausur - -');
    expect(short('Lernzettel Pilzkunde.md')).toBe('Uni/Pilzkunde/Klausur - -');
    expect(short('Pilzkunde Archiv.txt')).toBe('Uni/Pilzkunde - -');
  });

  it('erkennt Reihen wie Rechnungen in gewöhnlichen Ordnern', () => {
    const folders = [
      folder('Verwaltung/Rechnungen', ['Rechnung_2026-01.pdf', 'Rechnung_2026-02.pdf']),
      folder('Rezepte', ['Risotto.md']),
      folder('Archiv', ['Beleg 1.pdf', 'Beleg 2.pdf']),
    ];
    const found = suggest('Rechnung_2026-03 (1).pdf', [PILZKUNDE], folders)!;
    expect(found.folder).toBe('Verwaltung/Rechnungen');
    expect(found.reasons).toEqual(['Heißt wie „Rechnung_2026-01.pdf“ dort.']);
    expect(short('Rezepte Herbst.pdf', [], folders)).toBe('Rezepte - -');
    expect(suggest('Beleg 3.pdf', [], folders)).toBeNull();
  });

  it('schweigt, wenn nichts passt oder mehrere Orte gleich gut', () => {
    expect(suggest('IMG_4711.jpg')).toBeNull();
    expect(suggest('Kaufvertrag Fahrrad.pdf')).toBeNull();
    expect(suggest('Pilzkunde und Bodenkunde.pdf')).toBeNull();
    expect(suggest('Pilzkunde_05.pdf', [], [])).toBeNull();
  });

  it('kommt mit einem Fach oben im Vault zurecht', () => {
    const root = { ...PILZKUNDE, path: '/' };
    expect(suggest('Pilzkunde_05.pdf', [root])?.folder).toBe('Skripte');
  });
});
