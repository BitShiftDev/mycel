import { textComparer } from '@mycel/i18n';
import type { Vault } from '../vault/vault';
import type { VaultFile } from '../vault/vault-entry';
import { parseConflictPath } from './conflict-name';

/** Eine Konfliktkopie im Vault, über die noch niemand entschieden hat. */
export interface OpenConflict {
  readonly copy: VaultFile;
  /** Die Datei mit der eigenen Fassung; `null`, wenn sie fehlt oder inzwischen anders heißt. */
  readonly original: VaultFile | null;
  readonly device: string;
  readonly day: string;
}

/**
 * Alle offenen Konflikte. Es zählt allein, welche Kopien im Vault liegen: So stimmt die Liste auch
 * nach einem Neustart, und was auf einem anderen Gerät gelöst ist, verschwindet mit dem Sync.
 */
export function openConflicts(vault: Vault): OpenConflict[] {
  const compare = textComparer();
  return vault
    .files()
    .flatMap((copy) => {
      const name = parseConflictPath(copy.path);
      if (!name) return [];
      const { original, device, day } = name;
      return [{ copy, original: vault.getFile(original), device, day }];
    })
    .sort((a, b) => compare(a.copy.path, b.copy.path));
}
