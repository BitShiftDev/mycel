import { VaultFile, type VaultEntry, type VaultFolder } from '@mycel/core';

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/** Name eines Eintrags, wie der Dateibaum ihn zeigt: `.md` fällt weg, andere Endungen nicht. */
export function entryLabel(entry: VaultEntry): string {
  if (!(entry instanceof VaultFile)) return entry.name;
  return entry.extension === 'md' ? entry.basename : entry.name;
}

/**
 * Die Kinder eines Ordners in Anzeigereihenfolge: Ordner vor Dateien, beide natürlich sortiert
 * („Notiz 2“ vor „Notiz 10“), ohne Rücksicht auf Groß- und Kleinschreibung.
 */
export function sortedChildren(folder: VaultFolder): VaultEntry[] {
  return [...folder.children].sort(
    (a, b) =>
      Number(a instanceof VaultFile) - Number(b instanceof VaultFile) ||
      collator.compare(entryLabel(a), entryLabel(b)),
  );
}
