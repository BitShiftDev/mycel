import {
  isConflictCopy,
  VaultFile,
  VaultFolder,
  type MetadataCache,
  type Vault,
} from '@mycel/core';
import {
  isMaterialFolder,
  type CalendarDates,
  type FilingFolder,
  type FilingModule,
  type FilingPlaces,
} from '@mycel/core/lessons';
import { asMaterial, filesUnder, folderPlan, lessonNotePath } from '../folder-page/folder-content';

const isMaterial = (file: VaultFile) => !isConflictCopy(file);

export interface FilingPlacesInput {
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  /** Der Eingang selbst ist kein Ziel. */
  readonly inbox: VaultFolder | null;
  readonly today: string;
  /** Was der Kalender je Ordner sagt, siehe `SubjectCalendar`. */
  readonly calendar?: ReadonlyMap<string, CalendarDates>;
}

/** Ändert sich mit jeder `Termine.md`; andere Notizen sagen nichts über Termine. */
export function lessonNotesStamp(vault: Vault): string {
  return vault
    .markdownFiles()
    .filter((file) => file.parent && file.path === lessonNotePath(file.parent))
    .map(({ path, stat }) => `${path}:${stat.mtime}`)
    .join('\n');
}

function foldersIn(folder: VaultFolder): VaultFolder[] {
  return folder.children.filter((child): child is VaultFolder => child instanceof VaultFolder);
}

function pathsBelow(folder: VaultFolder, prefix = ''): string[] {
  return foldersIn(folder).flatMap((child) => {
    const path = `${prefix}${child.name}`;
    return [path, ...pathsBelow(child, `${path}/`)];
  });
}

/**
 * Alle Orte, an die eine Datei aus dem Eingang gehören kann. Ein Fach ist ein Ordner mit Terminen
 * oder mit Unterordnern wie „Skripte“; diese stehen nicht noch einmal einzeln in der Liste.
 */
export async function collectPlaces(input: FilingPlacesInput): Promise<FilingPlaces> {
  const { vault, metadataCache, inbox, today } = input;
  const modules: FilingModule[] = [];
  const folders: FilingFolder[] = [];

  const visit = async (folder: VaultFolder): Promise<void> => {
    const children = foldersIn(folder).filter((child) => child !== inbox);
    const direct = folder.children.filter((child) => child instanceof VaultFile);
    const hasMaterial = children.some((child) => isMaterialFolder(child.name));
    const noteFile = vault.getFile(lessonNotePath(folder));
    const calendar = input.calendar?.get(folder.path) ?? null;
    let isModule = false;
    // Nur was nach Terminen aussieht, wird ausgewertet; in einem großen Vault ist das wenig.
    if (hasMaterial || noteFile || calendar || (direct.length > 1 && folder.path !== '/')) {
      const files = filesUnder(folder, isMaterial);
      const note = noteFile ? await vault.cachedRead(noteFile).catch(() => null) : null;
      const plan = folderPlan({ folder, files, note, metadataCache, today, calendar });
      isModule = plan !== null || hasMaterial;
      if (isModule) {
        modules.push({
          path: folder.path,
          name: folder.path === '/' ? vault.name : folder.name,
          plan,
          files: files.map((file) => asMaterial(folder, file)),
          subfolders: pathsBelow(folder),
        });
      }
    }
    if (!isModule && folder.path !== '/') {
      folders.push({
        path: folder.path,
        name: folder.name,
        files: direct.map(({ basename, extension }) => ({ basename, extension })),
      });
    }
    for (const child of children) {
      if (!isModule || !isMaterialFolder(child.name)) await visit(child);
    }
  };

  await visit(vault.root);
  return { modules, folders };
}
