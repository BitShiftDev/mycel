import { VaultFile, VaultFolder, type MetadataCache } from '@mycel/core';
import {
  buildLessonPlan,
  isOwnKind,
  LESSON_NOTE_NAMES,
  newLessonNoteName,
  ownKindName,
  parseLessonNote,
  type CalendarDates,
  type LessonPlan,
  type MaterialFile,
  type MaterialKind,
} from '@mycel/core/lessons';
import { formatDate, t } from '@mycel/i18n';
import { childPath, sortedChildren } from '@mycel/api-v2';

export { fileIcon } from './file-icon';

/** So heißt die Art in der Oberfläche; das hängt am Profil des Vaults, steht also nicht fest. */
export const kindName = (kind: MaterialKind): string =>
  isOwnKind(kind) ? ownKindName(kind) : t(`lessons.${kind}`);

/**
 * Pfad der Notiz, in der ein Ordner seine Termine festhält: die vorhandene, egal in welcher Sprache
 * sie heißt, sonst der Pfad für eine neue.
 */
export function lessonNotePath(folder: VaultFolder): string {
  const known = LESSON_NOTE_NAMES.find((name) =>
    folder.children.some((child) => child instanceof VaultFile && child.name === name),
  );
  return childPath(folder, known ?? newLessonNoteName());
}

/** Ob ein Ordner in dieser Notiz seine Termine festhält. */
export function isLessonNote({ name, path, parent }: VaultFile): boolean {
  // Der Name zuerst: Sonst liefe die Suche im Ordner für jede Notiz des Vaults.
  return LESSON_NOTE_NAMES.includes(name) && parent !== null && path === lessonNotePath(parent);
}

/** Name dieser Notiz, wie er in Texten steht: „Termine“ oder „Sessions“. */
export function lessonNoteTitle(folder: VaultFolder): string {
  return lessonNotePath(folder).split('/').at(-1)!.replace(/\.md$/, '');
}

/** Alle sichtbaren Dateien unter einem Ordner in der Reihenfolge des Dateibaums. */
export function filesUnder(
  folder: VaultFolder,
  isShown: (file: VaultFile) => boolean,
): VaultFile[] {
  return sortedChildren(folder).flatMap((child) => {
    if (child instanceof VaultFolder) return filesUnder(child, isShown);
    return child instanceof VaultFile && isShown(child) ? [child] : [];
  });
}

/** Unterordner zwischen dem Ordner und der Datei, von außen nach innen. */
export function foldersBetween(folder: VaultFolder, file: VaultFile): string[] {
  const inside = folder.path === '/' ? file.path : file.path.slice(folder.path.length + 1);
  return inside.split('/').slice(0, -1);
}

export function asMaterial(folder: VaultFolder, file: VaultFile): MaterialFile {
  const { path, basename, extension } = file;
  return { path, basename, extension, folders: foldersBetween(folder, file) };
}

export interface FolderPlanInput {
  readonly folder: VaultFolder;
  /** Sichtbare Dateien unter dem Ordner, siehe {@link filesUnder}. */
  readonly files: readonly VaultFile[];
  /** Text von `Termine.md`; `null`, wenn es sie nicht gibt. */
  readonly note: string | null;
  readonly metadataCache: MetadataCache;
  readonly today: string;
  /** Was der Kalender zu diesem Ordner sagt. */
  readonly calendar?: CalendarDates | null;
}

/** Die Termine eines Ordners; `null`, wenn er keine hat. */
export function folderPlan(input: FolderPlanInput): LessonPlan | null {
  const { folder, files, note, metadataCache, today, calendar } = input;
  const notePath = lessonNotePath(folder);
  return buildLessonPlan({
    folderName: folder.name,
    files: files.filter((file) => file.path !== notePath).map((file) => asMaterial(folder, file)),
    note: note === null ? null : parseLessonNote(note),
    resolve: (link) => metadataCache.getFirstLinkpathDest(link, notePath)?.path ?? null,
    today,
    calendar: calendar ?? null,
  });
}

/** Der heutige Tag als `JJJJ-MM-TT` in der Zeitzone des Nutzers. */
export function localDay(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const DAY_MS = 86_400_000;

/** Tage von `from` bis `to`, beide als `JJJJ-MM-TT`; negativ, wenn `to` davor liegt. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** „8. Dez.“, in einem anderen Jahr als `today` mit Jahr; mit `weekday` „Di., 8. Dez.“. */
export function shortDay(day: string, today: string, { weekday = false } = {}): string {
  return formatDate(new Date(day), {
    ...(weekday ? { weekday: 'short' } : {}),
    day: 'numeric',
    month: 'short',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  });
}

/** „11. Februar 2027“. */
export function longDay(day: string): string {
  return formatDate(new Date(day), { dateStyle: 'long', timeZone: 'UTC' });
}

/** Art einer Datei in einem Wort: „Notiz“, „PDF“. */
export function fileType(extension: string): string {
  if (extension === 'md') return t('folderPage.note');
  return extension === '' ? t('folderPage.file') : extension.toUpperCase();
}
