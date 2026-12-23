import { t } from '@mycel/i18n';
import type { FileRecovery, Snapshot, Vault, VaultFile } from '@mycel/core';
import moment from 'moment';
import { saveOpenEditors, VaultChanges } from '../editor/vault-changes';
import type { Workspace } from '../workspace/workspace';

export interface RestoreHost {
  readonly vault: Vault;
  readonly workspace: Workspace;
  readonly recovery: FileRecovery;
}

export interface RestoredSnapshot {
  readonly file: VaultFile;
  readonly changes: VaultChanges;
}

/**
 * Setzt eine Datei auf den Stand eines Snapshots zurück; eine gelöschte entsteht neu. Der Stand
 * davor wird vorher gesichert und ist über `changes` auch sofort zurückzuholen.
 */
export async function restoreSnapshot(
  host: RestoreHost,
  snapshot: Snapshot,
): Promise<RestoredSnapshot> {
  const { vault, workspace, recovery } = host;
  const changes = new VaultChanges(vault, workspace);
  const existing = vault.getFile(snapshot.path);
  if (!existing) {
    return { file: await changes.create(snapshot.path, snapshot.data), changes };
  }
  await saveOpenEditors(workspace);
  await recovery.capture(existing.path);
  await changes.modify(existing, snapshot.data);
  return { file: existing, changes };
}

/** Pfad für die Kopie eines Snapshots, neben dem Original und noch frei. */
function copyPath(vault: Vault, snapshot: Snapshot): string {
  const dot = snapshot.path.lastIndexOf('.');
  const stem = snapshot.path.slice(0, dot);
  const extension = snapshot.path.slice(dot);
  const time = moment(snapshot.time).format('YYYY-MM-DD HH.mm');
  const base = t('fileRecovery.copyName', { name: stem, time });
  let path = `${base}${extension}`;
  for (let number = 2; vault.getEntry(path); number++) path = `${base} ${number}${extension}`;
  return path;
}

/** Legt den Stand eines Snapshots als neue Datei daneben, ohne die heutige zu ändern. */
export function restoreAsCopy(vault: Vault, snapshot: Snapshot): Promise<VaultFile> {
  return vault.create(copyPath(vault, snapshot), snapshot.data);
}
