import { readCurrent, type VaultChanges, type Workspace } from '@mycel/api-v2';
import type { MetadataCache, Vault, VaultFile, VaultFolder } from '@mycel/core';
import {
  assignInLessonNote,
  createLessonNote,
  type LessonAssignment,
  type LessonPlan,
} from '@mycel/core/lessons';
import { lessonNotePath } from './folder-content';

/** In einem Wiki-Link nicht unterzubringen; Notizen heißen nie so, andere Dateien schon. */
const BREAKS_LINKS = /[#^[\]|]/;

export interface LessonNoteContext {
  readonly vault: Vault;
  readonly workspace: Workspace;
  readonly metadataCache: MetadataCache;
}

/**
 * Hält in `Termine.md` des Ordners fest, zu welchem Termin eine Datei gehört, und legt die Notiz an,
 * wenn sie fehlt; `null` überlässt es wieder dem Dateinamen.
 */
export async function writeAssignment(
  { vault, workspace, metadataCache }: LessonNoteContext,
  changes: VaultChanges,
  folder: VaultFolder,
  plan: LessonPlan | null,
  file: VaultFile,
  assignment: LessonAssignment | null,
): Promise<void> {
  const path = lessonNotePath(folder);
  const link = metadataCache.fileToLinktext(file, path, true);
  const broken = assignment && BREAKS_LINKS.exec(link)?.[0];
  if (broken) {
    throw new Error(
      `Der Name enthält „${broken}“, das in Links nicht geht. Benenne die Datei zuerst um.`,
    );
  }
  const note = vault.getFile(path);
  const text = note
    ? await readCurrent(vault, workspace, note)
    : createLessonNote(plan?.lessons ?? []);
  const next = assignInLessonNote(
    text,
    assignment,
    link,
    (target) => metadataCache.getFirstLinkpathDest(target, path) === file,
  );
  if (note) await changes.modify(note, next);
  else if (assignment) await changes.create(path, next);
}
