import { inject, Service, signal } from '@angular/core';
import {
  availableChildPath,
  FileOperations,
  isInside,
  MoveTargetModal,
  showNotice,
  VaultChanges,
  type Workbench,
} from '@mycel/api-v2';
import { describeError, VaultFolder, type VaultFile } from '@mycel/core';
import type { FilingSuggestion, LessonPlan } from '@mycel/core/lessons';
import { counted } from '../folder-page/folder-content';
import { writeAssignment, type LessonNoteContext } from '../folder-page/lesson-assignment';
import { VaultSession } from '../session/vault-session';
import { offerUndo, showError } from '../workspace/offer-undo';
import type { DroppedFiles } from './dropped-files';
import { findInboxFolder } from './inbox-folder';
import { importFiles } from './inbox-import';

interface Context extends LessonNoteContext {
  readonly workbench: Workbench;
}

/** Eine Datei und wohin sie soll. */
export interface Filing {
  readonly file: VaultFile;
  readonly suggestion: FilingSuggestion;
  /** Termine des Fachs, falls `Termine.md` neu entsteht. */
  readonly plan: LessonPlan | null;
}

/** Freier Pfad für die Datei in einem Ordner; bei gleichem Namen mit Nummer dahinter. */
export function targetPath(folder: VaultFolder, file: VaultFile): string {
  const suffix = file.extension === '' ? '' : `.${file.extension}`;
  return availableChildPath(folder, file.basename, suffix);
}

/** Bei einem Fach mit seinem Namen: „Pilzkunde / Skripte“ statt nur „Skripte“. */
function placeName({ folder, module }: FilingSuggestion): string {
  const parent = module === null ? folder : module;
  return folder.slice(parent.lastIndexOf('/') + 1).replaceAll('/', ' / ');
}

/**
 * Was man im Eingang tut: Dateien hineinkopieren und an ihren Platz legen. Alles sind gewöhnliche
 * Dateioperationen, und jede bietet hinterher „Rückgängig“ an.
 */
@Service()
export class InboxActions {
  private readonly session = inject(VaultSession);
  /** Solange kopiert oder verschoben wird. */
  readonly busy = signal(false);

  /** Kopiert Dateien in den Eingang. */
  add({ files, folders }: DroppedFiles): Promise<void> {
    return this.run('Die Dateien ließen sich nicht hinzufügen', async (context) => {
      const { document } = context.workbench;
      if (folders > 0) {
        showNotice(document, 'Ordner nimmt der Eingang nicht an. Zieh die Dateien daraus hinein.');
      }
      if (files.length === 0) return;
      const changes = new VaultChanges(context.vault, context.workspace);
      const { added, failed } = await importFiles(context.vault, changes, files);
      if (added > 0) {
        const verb = added === 1 ? 'liegt' : 'liegen';
        offerUndo(document, `${counted(added, 'Datei', 'Dateien')} ${verb} im Eingang.`, changes);
      }
      for (const { name, error } of failed) {
        showError(document, `„${name}“ ließ sich nicht kopieren`, error);
      }
    });
  }

  /** Legt Dateien dorthin, wo Mycel sie vorschlägt; „Rückgängig“ nimmt alle zusammen zurück. */
  file(filings: readonly Filing[]): Promise<void> {
    return this.run('Ablegen ist gescheitert', async (context) => {
      const done: VaultChanges[] = [];
      let failure: string | null = null;
      for (const filing of filings) {
        try {
          done.push(await this.fileOne(context, filing));
        } catch (error) {
          console.error('Ablegen ist gescheitert:', error);
          failure = `„${filing.file.name}“ bleibt im Eingang: ${describeError(error)}`;
          break;
        }
      }
      const [first] = filings;
      if (done.length > 0 && first) {
        const message =
          filings.length === 1
            ? `„${first.file.name}“ liegt jetzt in „${placeName(first.suggestion)}“.`
            : `${counted(done.length, 'Datei', 'Dateien')} abgelegt.`;
        this.offerUndo(context, message, done);
      }
      if (failure !== null) showNotice(context.workbench.document, failure);
    });
  }

  /** Lässt einen Ordner wählen und legt die Datei gleich dort ab. */
  chooseFolder(file: VaultFile): void {
    const vault = this.session.vault();
    const workbench = this.session.workbench();
    if (!vault || !workbench) return;
    const inbox = findInboxFolder(vault);
    const isInInbox = (folder: VaultFolder) =>
      inbox !== null && (folder === inbox || isInside(folder, inbox));
    // Gleiche Namen sind kein Hindernis, die Datei bekommt dann eine Nummer.
    const operations = {
      moveProblem: (_entry: unknown, folder: VaultFolder) =>
        isInInbox(folder) ? 'Dort liegt die Datei schon.' : null,
    };
    void new MoveTargetModal(workbench, vault, operations, [file], (folder) =>
      this.run('Ablegen ist gescheitert', async (context) => {
        const { changes } = await this.operations(context).moveTo(file, targetPath(folder, file));
        const where = folder.path === '/' ? 'oben im Vault' : `in „${folder.name}“`;
        this.offerUndo(context, `„${file.name}“ liegt jetzt ${where}.`, [changes]);
      }),
    ).open();
  }

  private async fileOne(
    context: Context,
    { file, suggestion, plan }: Filing,
  ): Promise<VaultChanges> {
    const { vault } = context;
    const folder = vault.getFolder(suggestion.folder);
    if (!folder) throw new Error(`Den Ordner „${suggestion.folder}“ gibt es nicht mehr.`);
    const { changes } = await this.operations(context).moveTo(file, targetPath(folder, file));
    const { needsEntry, kind, number } = suggestion;
    const module = suggestion.module === null ? null : vault.getFolder(suggestion.module);
    if (!needsEntry || !module || kind === null) return changes;
    try {
      await writeAssignment(context, changes, module, plan, file, { number, kind });
    } catch (error) {
      await changes.undo();
      throw error;
    }
    return changes;
  }

  private operations({ vault, workspace, metadataCache, workbench }: Context): FileOperations {
    return new FileOperations({
      vault,
      workspace,
      metadataCache,
      updateLinks: () => workbench.config.get('alwaysUpdateLinks') !== false,
    });
  }

  private offerUndo(
    { workbench }: Context,
    message: string,
    changes: readonly VaultChanges[],
  ): void {
    offerUndo(workbench.document, message, {
      undo: async () => {
        const skipped: string[] = [];
        for (const each of [...changes].reverse()) skipped.push(...(await each.undo()));
        return skipped;
      },
    });
  }

  /** Eins nach dem anderen: Ein Doppelklick auf „Ablegen“ soll nicht zweimal verschieben. */
  private async run(failure: string, action: (context: Context) => Promise<void>): Promise<void> {
    const vault = this.session.vault();
    const workspace = this.session.workspace();
    const workbench = this.session.workbench();
    const metadataCache = this.session.metadataCache();
    if (this.busy() || !vault || !workspace || !workbench || !metadataCache) return;
    this.busy.set(true);
    try {
      await action({ vault, workspace, workbench, metadataCache });
    } catch (error) {
      showError(workbench.document, failure, error);
    } finally {
      this.busy.set(false);
    }
  }
}
