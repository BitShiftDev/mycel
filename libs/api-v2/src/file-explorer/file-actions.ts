import { VaultFile, VaultFolder, type Vault, type VaultEntry } from '@mycel/core';
import type { VaultChanges } from '../editor/vault-changes';
import { confirmDialog } from '../modal/confirm-dialog';
import { showNotice } from '../notice/notice';
import type { Workbench } from '../workbench/workbench';
import { entryLabel } from './sort-entries';
import { FileOperations, topLevelEntries, type OperationResult } from './file-operations';
import { MoveTargetModal } from './move-target-modal';

export interface FileActionsOptions {
  readonly workbench: Workbench;
  readonly vault: Vault;
  readonly operations: FileOperations;
  /** Meldet eine Änderung mit Knopf zum Zurücknehmen (`offerUndo` der Oberfläche). */
  readonly offerUndo: (document: Document, message: string, changes: VaultChanges) => void;
  /** Fehler in Klartext, mit dem, was gescheitert ist. */
  readonly onError: (what: string, error: unknown) => void;
}

/** Wie ein Eintrag in Hinweisen heißt. */
function titleOf(entry: VaultEntry): string {
  return `„${entryLabel(entry)}“`;
}

function describe(entries: readonly VaultEntry[]): string {
  const [first] = entries;
  return entries.length === 1 && first ? titleOf(first) : `${entries.length} Einträge`;
}

function linksNote(relinked: number): string {
  if (relinked === 0) return '';
  return relinked === 1
    ? ' Links in 1 Notiz angepasst.'
    : ` Links in ${relinked} Notizen angepasst.`;
}

function headingNote(retitled: number): string {
  return retitled === 0 ? '' : ' Überschrift angepasst.';
}

/**
 * Was der Nutzer mit Dateien und Ordnern tut, samt Rückmeldung (Bauplan 9.1, Punkt 6): Löschen
 * und Verschieben laufen sofort, ein Hinweis bietet Rückgängig an; Fehler stehen in Klartext.
 * Dateibaum, Befehle und Tab-Menü teilen diese Abläufe.
 */
export class FileActions {
  constructor(private readonly options: FileActionsOptions) {}

  get operations(): FileOperations {
    return this.options.operations;
  }

  private get document(): Document {
    return this.options.workbench.document;
  }

  private run<T>(what: string, work: () => Promise<T>): Promise<T | null> {
    return work().catch((error: unknown) => {
      this.options.onError(what, error);
      return null;
    });
  }

  /**
   * Verschiebt in den Papierkorb. Nur wenn der Inhalt zu groß ist, um ihn für Rückgängig
   * vorzuhalten, fragt vorher ein Dialog: Das ist das Unumkehrbare, das eine Rückfrage verdient.
   */
  async trash(entries: readonly VaultEntry[]): Promise<boolean> {
    const targets = topLevelEntries(entries);
    if (targets.length === 0) return false;
    if (this.options.operations.exceedsUndoLimit(targets)) {
      const { workbench } = this.options;
      const confirmed = await confirmDialog({
        document: workbench.document,
        keymap: workbench.keymap,
        title: `${describe(targets)} löschen?`,
        message:
          'Der Inhalt ist zu groß, um ihn in Mycel zurückzuholen. Er landet im Papierkorb des Systems und lässt sich von dort wiederherstellen.',
        confirmLabel: 'In den Papierkorb',
        warning: true,
      });
      if (!confirmed) return false;
    }
    const result = await this.run('Löschen ist gescheitert', () =>
      this.options.operations.trash(targets),
    );
    if (!result) return false;
    const message = `${describe(targets)} in den Papierkorb verschoben.`;
    if (result.undoable) this.options.offerUndo(this.document, message, result.changes);
    else showNotice(this.document, message, { duration: 12_000 });
    return true;
  }

  /** Benennt um; `name` ist der volle Name. Hinweis mit Rückgängig, wenn Links mitzogen. */
  async rename(entry: VaultEntry, name: string): Promise<boolean> {
    const before = titleOf(entry);
    const result = await this.run('Umbenennen ist gescheitert', () =>
      this.options.operations.rename(entry, name),
    );
    if (!result) return false;
    // Ein schlichtes Umbenennen sieht man sofort; ein Hinweis kommt nur, wenn Links oder die
    // Überschrift mitzogen.
    if (result.relinked > 0 || result.retitled > 0)
      this.report(`${before} in ${titleOf(entry)} umbenannt.`, result);
    return true;
  }

  async move(entries: readonly VaultEntry[], folder: VaultFolder): Promise<boolean> {
    const targets = topLevelEntries(entries);
    const result = await this.run('Verschieben ist gescheitert', () =>
      this.options.operations.move(targets, folder),
    );
    if (!result) return false;
    const where = folder.path === '/' ? 'den Vault-Stamm' : `„${folder.name}“`;
    if (result.changes.isEmpty) return true;
    this.report(`${describe(targets)} nach ${where} verschoben.`, result);
    return true;
  }

  /** Öffnet die Ordnerwahl zum Verschieben, für Tastatur und Menü. */
  chooseFolderAndMove(entries: readonly VaultEntry[]): void {
    const targets = topLevelEntries(entries);
    if (targets.length === 0) return;
    const { workbench, vault, operations } = this.options;
    void new MoveTargetModal(workbench, vault, operations, targets, (folder) =>
      this.move(targets, folder),
    ).open();
  }

  /** Kopiert eine Datei neben das Original; der Hinweis bietet an, die Kopie zu verwerfen. */
  async duplicate(file: VaultFile): Promise<VaultFile | null> {
    const result = await this.run('Duplizieren ist gescheitert', () =>
      this.options.operations.duplicate(file),
    );
    if (!result) return null;
    this.options.offerUndo(this.document, `${titleOf(file)} dupliziert.`, result.changes);
    return result.file;
  }

  private report(message: string, result: OperationResult): void {
    this.options.offerUndo(
      this.document,
      `${message}${linksNote(result.relinked)}${headingNote(result.retitled)}`,
      result.changes,
    );
  }
}
