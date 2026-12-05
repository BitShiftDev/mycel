import { showNotice, type VaultChanges } from '@mycel/api-v2';

/** Etwas länger als üblich: Wer zurücknehmen will, muss das Ergebnis erst ansehen. */
const UNDO_DURATION_MS = 12_000;

async function undo(document: Document, changes: VaultChanges): Promise<void> {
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
export function offerUndo(document: Document, message: string, changes: VaultChanges): void {
  showNotice(document, message, {
    duration: UNDO_DURATION_MS,
    action: { label: 'Rückgängig', run: () => void undo(document, changes) },
  });
}

/** Fehler in Klartext; der Stacktrace bleibt in der Konsole. */
export function showError(document: Document, what: string, error: unknown): void {
  console.error(`${what}:`, error);
  const message = error instanceof Error ? error.message : String(error);
  showNotice(document, `${what}: ${message}`, { duration: UNDO_DURATION_MS });
}
