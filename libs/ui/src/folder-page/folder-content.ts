import { VaultFile, VaultFolder, type MetadataCache } from '@mycel/core';
import {
  buildLessonPlan,
  LESSON_NOTE_NAME,
  parseLessonNote,
  type CalendarDates,
  type LessonPlan,
  type MaterialFile,
  type MaterialKind,
} from '@mycel/core/lessons';
import { childPath, sortedChildren } from '@mycel/api-v2';

export { fileIcon } from './file-icon';

export const KIND_NAMES: Readonly<Record<MaterialKind, string>> = {
  script: 'Skript',
  notes: 'Mitschrift',
  summary: 'Zusammenfassung',
  exercise: 'Übung',
};

/** Pfad der Notiz, in der ein Ordner seine Termine festhält; es muss sie nicht geben. */
export function lessonNotePath(folder: VaultFolder): string {
  return childPath(folder, LESSON_NOTE_NAME);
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
  return new Intl.DateTimeFormat('de', {
    ...(weekday ? { weekday: 'short' } : {}),
    day: 'numeric',
    month: 'short',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(new Date(day));
}

/** „11. Februar 2027“. */
export function longDay(day: string): string {
  return new Intl.DateTimeFormat('de', { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(day),
  );
}

/** Eine Anzahl mit dem passenden Wort: „1 Datei“, „3 Dateien“. */
export function counted(count: number, one: string, many: string): string {
  return `${count.toLocaleString('de')} ${count === 1 ? one : many}`;
}

/** Art einer Datei in einem Wort: „Notiz“, „PDF“. */
export function fileType(extension: string): string {
  if (extension === 'md') return 'Notiz';
  return extension === '' ? 'Datei' : extension.toUpperCase();
}
