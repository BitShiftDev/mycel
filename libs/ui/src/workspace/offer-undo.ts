import { describeError } from '@mycel/core';
import { showNotice, type VaultChanges } from '@mycel/api-v2';

/** Etwas länger als üblich: Wer zurücknehmen will, muss das Ergebnis erst ansehen. */
const UNDO_DURATION_MS = 12_000;

/** Was sich zurücknehmen lässt; auch mehrere Änderungen zusammen. */
export type Undoable = Pick<VaultChanges, 'undo'>;

async function undo(document: Document, changes: Undoable): Promise<void> {
  try {
    const skipped = await changes.undo();
    showNotice(
      document,
      skipped.length === 0
        ? 'Rückgängig gemacht.'
        : `Nicht zurückgenommen, weil seitdem geändert: ${skipped.join(', ')}`,
    );
  } catch (error) {
    showError(document, 'Rückgängig ist gescheitert', error);
  }
}

/** Meldet eine ausgeführte Änderung an Dateien mit Knopf zum Zurücknehmen. */
export function offerUndo(document: Document, message: string, changes: Undoable): void {
  showNotice(document, message, {
    duration: UNDO_DURATION_MS,
    action: { label: 'Rückgängig', run: () => void undo(document, changes) },
  });
}

/** Fehler in Klartext; der Stacktrace bleibt in der Konsole. */
export function showError(document: Document, what: string, error: unknown): void {
  console.error(`${what}:`, error);
  showNotice(document, `${what}: ${describeError(error)}`, { duration: UNDO_DURATION_MS });
}
