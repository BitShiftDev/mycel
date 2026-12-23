import { availableChildPath, type VaultChanges } from '@mycel/api-v2';
import { newVaultWords } from '@mycel/i18n';
import { avoidReservedName, type Vault } from '@mycel/core';
import { findInboxFolder } from './inbox-folder';

/** In Dateinamen auf einem der Systeme nicht erlaubt; macOS und Linux lassen einiges davon zu. */
const FORBIDDEN_IN_NAMES = /[\\/:*?"<>|]/g;
/** In Notizen brechen auch diese Zeichen Links. */
const FORBIDDEN_IN_NOTES = /[#^[\]]/g;

/** Name und Endung (mit Punkt) einer Kopie im Vault. */
export function nameInVault(name: string): { readonly base: string; readonly suffix: string } {
  const dot = name.lastIndexOf('.');
  const suffix = dot > 0 ? name.slice(dot).replace(FORBIDDEN_IN_NAMES, '-').trimEnd() : '';
  let base = (dot > 0 ? name.slice(0, dot) : name).replace(FORBIDDEN_IN_NAMES, '-');
  if (suffix.toLowerCase() === '.md') base = base.replace(FORBIDDEN_IN_NOTES, '-');
  // Mit einem Punkt am Anfang bliebe die Datei im Vault unsichtbar.
  base = base.replace(/^[.\s]+|[.\s]+$/g, '');
  return { base: base === '' ? newVaultWords().file : avoidReservedName(base), suffix };
}

export interface ImportResult {
  readonly added: number;
  readonly failed: readonly { readonly name: string; readonly error: unknown }[];
}

/**
 * Kopiert Dateien in den Ordner des Eingangs und legt ihn an, wenn er fehlt. Die Originale bleiben,
 * wo sie sind. Eine Datei, die sich nicht lesen lässt, hält die übrigen nicht auf.
 */
export async function importFiles(
  vault: Vault,
  changes: VaultChanges,
  files: readonly File[],
): Promise<ImportResult> {
  const failed: { name: string; error: unknown }[] = [];
  let added = 0;
  for (const file of files) {
    try {
      const data = await file.arrayBuffer();
      const folder =
        findInboxFolder(vault) ?? (await changes.createFolder(newVaultWords().inboxFolder));
      const { base, suffix } = nameInVault(file.name);
      await changes.createBinary(availableChildPath(folder, base, suffix), data);
      added++;
    } catch (error) {
      failed.push({ name: file.name, error });
    }
  }
  return { added, failed };
}
