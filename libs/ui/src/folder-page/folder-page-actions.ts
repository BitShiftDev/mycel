import { inject, Service } from '@angular/core';
import {
  availableChildPath,
  childPath,
  focusEditor,
  Keymap,
  readCurrent,
  VaultChanges,
  type Workbench,
} from '@mycel/api-v2';
import { VaultFolder, type VaultFile } from '@mycel/core';
import {
  createLessonNote,
  newNotePlace,
  readMaterialName,
  setLessonDates,
  type Lesson,
  type LessonAssignment,
  type LessonPlan,
  type NoteKind,
} from '@mycel/core/lessons';
import { t } from '@mycel/i18n';
import { VaultSession } from '../session/vault-session';
import { minutesText } from '../templates/template-picker';
import { offerUndo, showError } from '../workspace/offer-undo';
import { asMaterial, lessonNotePath, lessonNoteTitle } from './folder-content';
import { writeAssignment, type LessonNoteContext } from './lesson-assignment';

interface Context extends LessonNoteContext {
  readonly workbench: Workbench;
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
   * Vorlagen-Plugins sie füllen können; nur Mitschriften in Profilen mit Vorlagen beginnen mit einer.
   */
  createNote(
    folder: VaultFolder,
    plan: LessonPlan,
    lesson: Lesson,
    kind: NoteKind,
    event: MouseEvent,
  ): Promise<void> {
    const mode = Keymap.isModEvent(event);
    return this.run(t('folderPage.createFailed'), async (context) => {
      const { vault, workspace } = context;
      const subfolders = folder.children
        .filter((child) => child instanceof VaultFolder)
        .map((child) => child.name);
      const place = newNotePlace(plan, lesson, kind, subfolders);
      const parent = vault.getFolder(
        place.folder === '' ? folder.path : childPath(folder, place.folder),
      );
      if (!parent) throw new Error(t('folderPage.folderGone', { name: place.folder }));
      const changes = new VaultChanges(vault, workspace);
      const path = availableChildPath(parent, place.name, '.md');
      const title = path.split('/').at(-1)!.slice(0, -'.md'.length);
      const text = kind === 'notes' ? await minutesText(context, title, lesson.date) : '';
      const note = await changes.create(path, text);
      // Sagt der Name den Termin nicht, hält ihn `Termine.md` fest; sonst läge die Notiz gleich
      // unter „Noch ohne Termin“.
      const read = readMaterialName(asMaterial(folder, note));
      if (read.kind !== kind || read.number !== lesson.number) {
        await writeAssignment(context, changes, folder, plan, note, {
          number: lesson.number,
          kind,
        });
      }
      const [script] = lesson.files.script;
      if (script && mode === false && workspace.trailsEnabled) {
        await workspace.followFile(script.path);
      }
      focusEditor(await workspace.followFile(note.path, mode));
      this.offerUndo(context, t('folderPage.created', { name: note.basename }), changes);
    });
  }

  /** Ordnet eine Datei einem Termin zu; `null` überlässt es wieder ihrem Namen. */
  assign(
    folder: VaultFolder,
    plan: LessonPlan | null,
    file: VaultFile,
    assignment: LessonAssignment | null,
  ): Promise<void> {
    return this.run(t('folderPage.assignFailed'), async (context) => {
      const changes = new VaultChanges(context.vault, context.workspace);
      await writeAssignment(context, changes, folder, plan, file, assignment);
      if (changes.isEmpty) return;
      const name = file.basename;
      const message =
        assignment === null
          ? t('folderPage.recognizedAgain', { name })
          : assignment.number === null
            ? t('folderPage.belongsToNone', { name })
            : t('folderPage.belongsTo', { name, number: assignment.number });
      this.offerUndo(context, message, changes);
    });
  }

  /** Öffnet `Termine.md` und legt sie vorher mit den erkannten Terminen an, wenn sie fehlt. */
  editLessons(
    folder: VaultFolder,
    plan: LessonPlan | null,
    event: MouseEvent | KeyboardEvent,
  ): Promise<void> {
    const mode = Keymap.isModEvent(event);
    const name = lessonNoteTitle(folder);
    return this.run(t('folderPage.openFailed', { name }), async (context) => {
      const { vault, workspace } = context;
      const path = lessonNotePath(folder);
      const changes = new VaultChanges(vault, workspace);
      if (!vault.getFile(path)) await changes.create(path, createLessonNote(plan?.lessons ?? []));
      await workspace.followFile(path, mode);
      if (!changes.isEmpty) this.offerUndo(context, t('folderPage.created', { name }), changes);
    });
  }

  /** Schreibt die Tage aus dem Kalender in `Termine.md`; vorher ändert der Kalender keine Notiz. */
  adoptDates(folder: VaultFolder, plan: LessonPlan): Promise<void> {
    return this.run(t('folderPage.adoptFailed'), async (context) => {
      const { vault, workspace } = context;
      const pending = plan.calendar?.pending;
      if (!pending) return;
      const path = lessonNotePath(folder);
      const note = vault.getFile(path);
      const text = note
        ? await readCurrent(vault, workspace, note)
        : createLessonNote(plan.lessons);
      const changes = new VaultChanges(vault, workspace);
      const next = setLessonDates(text, pending);
      if (note) await changes.modify(note, next);
      else await changes.create(path, next);
      const dates = t('folderPage.adoptedDates', { count: pending.rows.length });
      const what =
        pending.exam === null
          ? dates
          : pending.rows.length === 0
            ? t('folderPage.adoptedExam')
            : t('folderPage.adoptedBoth', { dates });
      this.offerUndo(
        context,
        t('folderPage.adopted', { note: lessonNoteTitle(folder), what }),
        changes,
      );
    });
  }

  /** Eine leere Notiz „Unbenannt“ im Ordner, wie aus dem Dateibaum. */
  createUntitled(folder: VaultFolder, event: MouseEvent): Promise<void> {
    const mode = Keymap.isModEvent(event);
    return this.run(t('folderPage.createFailed'), async ({ vault, workspace }) => {
      const note = await vault.create(
        availableChildPath(folder, t('fileActions.untitled'), '.md'),
        '',
      );
      await workspace.followFile(note.path, mode);
    });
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
