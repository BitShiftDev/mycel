import { VaultFile, type VaultFolder } from '@mycel/core';

/** Ein Eintrag im Dateibaum, unveränderlich und fertig sortiert. */
export type FileTreeNode =
  | {
      readonly kind: 'folder';
      readonly path: string;
      readonly name: string;
      readonly children: readonly FileTreeNode[];
    }
  | {
      readonly kind: 'file';
      readonly path: string;
      /** Name ohne `.md`; andere Endungen bleiben sichtbar. */
      readonly name: string;
      readonly extension: string;
    };

const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

/**
 * Baut den Dateibaum aus dem Vault-Modell: Ordner vor Dateien, beide natürlich sortiert
 * („Notiz 2“ vor „Notiz 10“), ohne Rücksicht auf Groß- und Kleinschreibung.
 */
export function toFileTree(folder: VaultFolder): FileTreeNode[] {
  const folders = folder.children
    .filter((entry): entry is VaultFolder => !(entry instanceof VaultFile))
    .sort((a, b) => collator.compare(a.name, b.name))
    .map((entry): FileTreeNode => ({
      kind: 'folder',
      path: entry.path,
      name: entry.name,
      children: toFileTree(entry),
    }));
  const files = folder.children
    .filter((entry): entry is VaultFile => entry instanceof VaultFile)
    .map((file): FileTreeNode => ({
      kind: 'file',
      path: file.path,
      name: file.extension === 'md' ? file.basename : file.name,
      extension: file.extension,
    }))
    .sort((a, b) => collator.compare(a.name, b.name));
  return [...folders, ...files];
}
