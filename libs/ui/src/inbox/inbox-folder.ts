import { inEveryLanguage } from '@mycel/i18n';
import { VaultFile, VaultFolder, type Vault, type VaultEntry } from '@mycel/core';

/** So heißt der Ordner, den Mycel für den Eingang anlegt, je Sprache einer. */
const OWN_NAMES = inEveryLanguage(({ inboxFolder }) => inboxFolder);
/** Ordner, die schon als Eingang dienen, auch nummerierte wie „00 Inbox“. */
const INBOX_NAMES = /^(?:\d{1,3}[\s._-]*)?(?:eingang|inbox)$/i;

/**
 * Der Ordner des Eingangs; `null`, solange es keinen gibt. Er ist ein gewöhnlicher Ordner oben im
 * Vault: Was dort liegt, steht im Eingang, egal, wie es hineinkam.
 */
export function findInboxFolder(vault: Vault): VaultFolder | null {
  for (const name of OWN_NAMES) {
    const own = vault.getFolder(name);
    if (own) return own;
  }
  return (
    vault.root.children.find(
      (child): child is VaultFolder => child instanceof VaultFolder && INBOX_NAMES.test(child.name),
    ) ?? null
  );
}

/** Wie viele Dateien im Eingang warten, auch in Unterordnern. */
export function countInboxFiles(vault: Vault): number {
  const count = (entry: VaultEntry): number => {
    if (entry instanceof VaultFolder) return entry.children.reduce((sum, e) => sum + count(e), 0);
    return entry instanceof VaultFile ? 1 : 0;
  };
  const folder = findInboxFolder(vault);
  return folder ? count(folder) : 0;
}

export function isInboxFolder(vault: Vault, entry: VaultEntry): boolean {
  return entry instanceof VaultFolder && findInboxFolder(vault) === entry;
}
