import { VaultFile, type Vault, type VaultFolder } from '@mycel/core';
import { t } from '@mycel/i18n';

/**
 * Typ im `DataTransfer`, mit dem Dateien des Vaults gezogen werden, etwa aus dem Dateibaum:
 * ein Pfad je Zeile.
 */
export const VAULT_FILE_DRAG_TYPE = 'application/x-mycel-file';

/** Ein leeres Canvas, wie `serializeCanvas` es schreibt. */
const EMPTY_FILE = '{\n\t"nodes": [],\n\t"edges": []\n}\n';

/** Legt ein leeres Canvas mit freiem Namen im Ordner an. */
export function createCanvasFile(
  vault: Vault,
  folder: VaultFolder = vault.root,
): Promise<VaultFile> {
  const prefix = folder.isRoot() ? '' : `${folder.path}/`;
  const name = t('fileActions.untitled');
  let path = `${prefix}${name}.canvas`;
  for (let number = 1; vault.getEntry(path); number++) {
    path = `${prefix}${name} ${number}.canvas`;
  }
  return vault.create(path, EMPTY_FILE);
}

/**
 * Zieht umbenannte Dateien in den Canvas-Dateien nach, die gerade nicht offen sind; offene tun das
 * selbst. Umbenennungen eines Ablaufs, etwa beim Verschieben eines Ordners, laufen gesammelt.
 *
 * @param isOpen ob eine Ansicht das Canvas an diesem Pfad hält
 * @param onError Fehler beim Schreiben; Standard ist `console.error`
 * @returns meldet das Nachziehen ab.
 */
export function followCanvasRenames(
  vault: Vault,
  isOpen: (path: string) => boolean,
  onError: (error: unknown) => void = (error) =>
    console.error('Canvas-Dateien ließen sich nicht nachziehen:', error),
): () => void {
  /** Alter Pfad → neuer Pfad. */
  let pending = new Map<string, string>();
  let queue: Promise<void> = Promise.resolve();

  const flush = () => {
    const renames = pending;
    pending = new Map();
    queue = queue
      .then(async () => {
        const { renameInCanvasFiles } = await import('./canvas-rename');
        await renameInCanvasFiles(vault, renames, isOpen);
      })
      .catch(onError);
  };

  return vault.on((event) => {
    if (event.type !== 'rename' || !(event.entry instanceof VaultFile)) return;
    if (pending.size === 0) queueMicrotask(flush);
    // Zweimal umbenannt: Der erste alte Pfad zeigt gleich auf den neuesten.
    for (const [from, to] of pending) {
      if (to === event.oldPath) pending.set(from, event.entry.path);
    }
    pending.set(event.oldPath, event.entry.path);
  });
}
