import { inject, Service } from '@angular/core';
import {
  availableChildPath,
  childPath,
  Keymap,
  readCurrent,
  VaultChanges,
  type Workbench,
  type Workspace,
} from '@mycel/api-v2';
import { VaultFolder, type MetadataCache, type Vault, type VaultFile } from '@mycel/core';
import {
  assignInLessonNote,
  createLessonNote,
  newNotePlace,
  readMaterialName,
  type Lesson,
  type LessonAssignment,
  type LessonPlan,
  type NoteKind,
} from '@mycel/core/lessons';
import { VaultSession } from '../session/vault-session';
import { offerUndo, showError } from '../workspace/offer-undo';
import { asMaterial, lessonNotePath } from './folder-content';

/** In einem Wiki-Link nicht unterzubringen; Notizen heißen nie so, andere Dateien schon. */
const BREAKS_LINKS = /[#^[\]|]/;

interface Context {
  readonly vault: Vault;
  readonly workspace: Workspace;
  readonly workbench: Workbench;
  readonly metadataCache: MetadataCache;
}

/**
 * Was man auf einer Ordnerseite ändern kann: fehlende Notizen anlegen, Dateien einem Termin
 * zuordnen und `Termine.md` anlegen. Jede Änderung bietet hinterher „Rückgängig“ an.
 */
@Service()
export class FolderPageActions {
  private readonly session = inject(VaultSession);
  private busy = false;

  /**
   * Legt Mitschrift oder Zusammenfassung zu einem Termin an und öffnet sie; das Skript des Termins
   * kommt daneben, wenn nichts anderes verlangt ist. Die Notiz ist leer wie jede neue, damit
   * Vorlagen-Plugins sie füllen können.
   */
  createNote(
    folder: VaultFolder,
    plan: LessonPlan,
    lesson: Lesson,
    kind: NoteKind,
    event: MouseEvent,
  ): Promise<void> {
    const mode = Keymap.isModEvent(event);
    return this.run('Die Notiz ließ sich nicht anlegen', async (context) => {
      const { vault, workspace } = context;
      const subfolders = folder.children
        .filter((child) => child instanceof VaultFolder)
        .map((child) => child.name);
      const place = newNotePlace(plan, lesson, kind, subfolders);
      const parent = vault.getFolder(
        place.folder === '' ? folder.path : childPath(folder, place.folder),
      );
      if (!parent) throw new Error(`Den Ordner „${place.folder}“ gibt es nicht mehr.`);
      const changes = new VaultChanges(vault, workspace);
      const note = await changes.create(availableChildPath(parent, place.name, '.md'), '');
      // Sagt der Name den Termin nicht, hält ihn `Termine.md` fest; sonst läge die Notiz gleich
      // unter „Noch ohne Termin“.
      const read = readMaterialName(asMaterial(folder, note));
      if (read.kind !== kind || read.number !== lesson.number) {
        await this.writeAssignment(context, changes, folder, plan, note, {
          number: lesson.number,
          kind,
        });
      }
      const [script] = lesson.files.script;
      if (script && mode === false && workspace.trailsEnabled) {
        await workspace.followFile(script.path);
      }
      await workspace.followFile(note.path, mode);
      this.offerUndo(context, `„${note.basename}“ angelegt.`, changes);
    });
  }

  /** Ordnet eine Datei einem Termin zu; `null` überlässt es wieder ihrem Namen. */
  assign(
    folder: VaultFolder,
    plan: LessonPlan | null,
    file: VaultFile,
    assignment: LessonAssignment | null,
  ): Promise<void> {
    return this.run('Die Datei ließ sich nicht zuordnen', async (context) => {
      const changes = new VaultChanges(context.vault, context.workspace);
      await this.writeAssignment(context, changes, folder, plan, file, assignment);
      if (changes.isEmpty) return;
      const place =
        assignment === null
          ? 'wird wieder am Namen erkannt'
          : assignment.number === null
            ? 'gehört zu keinem Termin'
            : `gehört zu Termin ${assignment.number}`;
      this.offerUndo(context, `„${file.basename}“ ${place}.`, changes);
    });
  }

  /** Öffnet `Termine.md` und legt sie vorher mit den erkannten Terminen an, wenn sie fehlt. */
  editLessons(
    folder: VaultFolder,
    plan: LessonPlan | null,
    event: MouseEvent | KeyboardEvent,
  ): Promise<void> {
    const mode = Keymap.isModEvent(event);
    return this.run('„Termine“ ließ sich nicht öffnen', async (context) => {
      const { vault, workspace } = context;
      const path = lessonNotePath(folder);
      const changes = new VaultChanges(vault, workspace);
      if (!vault.getFile(path)) await changes.create(path, createLessonNote(plan?.lessons ?? []));
      await workspace.followFile(path, mode);
      if (!changes.isEmpty) this.offerUndo(context, '„Termine“ angelegt.', changes);
    });
  }

  /** Eine leere Notiz „Unbenannt“ im Ordner, wie aus dem Dateibaum. */
  createUntitled(folder: VaultFolder, event: MouseEvent): Promise<void> {
    const mode = Keymap.isModEvent(event);
    return this.run('Die Notiz ließ sich nicht anlegen', async ({ vault, workspace }) => {
      const note = await vault.create(availableChildPath(folder, 'Unbenannt', '.md'), '');
      await workspace.followFile(note.path, mode);
    });
  }

  private async writeAssignment(
    { vault, workspace, metadataCache }: Context,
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

  /** Eins nach dem anderen: Ein Doppelklick auf „Anlegen“ soll nicht zwei Notizen anlegen. */
  private async run(failure: string, action: (context: Context) => Promise<void>): Promise<void> {
    const vault = this.session.vault();
    const workspace = this.session.workspace();
    const workbench = this.session.workbench();
    const metadataCache = this.session.metadataCache();
    if (this.busy || !vault || !workspace || !workbench || !metadataCache) return;
    this.busy = true;
    try {
      await action({ vault, workspace, workbench, metadataCache });
    } catch (error) {
      showError(workbench.document, failure, error);
    } finally {
      this.busy = false;
    }
  }

  private offerUndo({ workbench }: Context, message: string, changes: VaultChanges): void {
    offerUndo(workbench.document, message, changes);
  }
}
