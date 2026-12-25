import { knownProfiles, LANGUAGES, newVaultWords, vaultWords } from '@mycel/i18n';
import { formatDay } from './lesson-note';
import type { Lesson, LessonPlan } from './lesson-plan';
import type { MaterialKind } from './material-kinds';
import {
  isMaterialFolder,
  namePattern,
  readMaterialName,
  type MaterialFile,
  type NamePattern,
} from './material-name';

/** Arten, die man selbst schreibt; Skripte und Übungen kommen als Datei. */
export type NoteKind = Extract<MaterialKind, 'notes' | 'summary'>;

export interface NewNotePlace {
  /** Unterordner relativ zum Ordner der Seite; leer für den Ordner selbst. */
  readonly folder: string;
  /** Name ohne Endung. */
  readonly name: string;
}

/** Auf einem der Systeme oder in Links nicht erlaubt. */
const FORBIDDEN = /[\\/:*?"<>|#^[\]]/g;

/** Die häufigste Angabe; bei Gleichstand die letzte. */
export function mostFrequent<T>(items: readonly T[], keyOf: (item: T) => string): T | null {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(keyOf(item), (counts.get(keyOf(item)) ?? 0) + 1);
  const most = Math.max(0, ...counts.values());
  return [...items].reverse().find((item) => counts.get(keyOf(item)) === most) ?? null;
}

/**
 * Ordner und Name für eine neue Notiz zu einem Termin, passend zu dem, was schon da ist: Heißen die
 * anderen „3. Vorlesung 03.11.2026“, heißt die nächste „4. Vorlesung 10.11.2026“. Ohne Vorbild
 * entsteht „Mitschrift 4 Sporen“, auf Englisch „Notes 4 Sporen“ und im Profil „Arbeit“ „Protokoll 4
 * Sporen“; gibt es schon solche Namen, auch mit einem früheren Begriff, geht es mit deren Wort weiter.
 */
export function newNotePlace(
  plan: LessonPlan,
  lesson: Lesson,
  kind: NoteKind,
  subfolders: readonly string[],
): NewNotePlace {
  const siblings = plan.lessons
    .flatMap((other) => other.files[kind])
    .filter((file) => file.extension === 'md');
  const folder =
    mostFrequent(
      siblings.map((file) => file.folders.join('/')),
      (path) => path,
    ) ??
    subfolders.find((name) => isFolderFor(name, kind)) ??
    '';
  return {
    folder,
    name: nameLikeSiblings(siblings, lesson) ?? defaultName(siblings, lesson, kind),
  };
}

/** Ob Dateien dieser Art in den Unterordner gehören, etwa Mitschriften in „Vorlesungen“. */
export function isFolderFor(name: string, kind: MaterialKind, extension = 'md'): boolean {
  if (!isMaterialFolder(name)) return false;
  const probe: MaterialFile = { path: '', basename: '', extension, folders: [name] };
  return readMaterialName(probe).kind === kind;
}

/** Ein Muster zählt erst, wenn es sich wiederholt; sonst steckt ein Thema darin. */
function nameLikeSiblings(siblings: readonly MaterialFile[], lesson: Lesson): string | null {
  const patterns = siblings
    .map((file) => namePattern(file.basename))
    .filter((pattern): pattern is NamePattern => pattern !== null);
  const repeated = patterns.filter(
    ({ pattern }) => patterns.filter((other) => other.pattern === pattern).length > 1,
  );
  const best = mostFrequent(repeated, ({ pattern }) => pattern);
  if (!best) return null;
  const date = lesson.date
    ? best.paddedDate
      ? formatDay(lesson.date)
      : formatDay(lesson.date).replace(/(^|\.)0/g, '$1')
    : '';
  return clean(
    best.pattern
      .replace('{n}', String(lesson.number).padStart(best.digits, '0'))
      .replace('{d}', date),
  );
}

function defaultName(siblings: readonly MaterialFile[], lesson: Lesson, kind: NoteKind): string {
  const used = LANGUAGES.flatMap((language) =>
    knownProfiles().map((profile) => vaultWords(language, profile).newNotes[kind]),
  ).find((word) => siblings.some(({ basename }) => basename.startsWith(`${word} `)));
  return clean(`${used ?? newVaultWords().newNotes[kind]} ${lesson.number} ${lesson.topic}`);
}

function clean(name: string): string {
  return name
    .replace(FORBIDDEN, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[\s._-]+$/, '')
    .trim();
}
