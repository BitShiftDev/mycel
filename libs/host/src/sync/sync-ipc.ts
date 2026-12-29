import { t } from '@mycel/i18n';
import { SYNC_CHANNELS, type SyncStepOptions, type VaultSyncTransport } from '@mycel/core';
import { hostname } from 'node:os';
import type { CreationTimes } from '../vault/creation-times';
import type { FsVaultAdapter } from '../vault/fs-vault-adapter';
import { GitSync } from './git-sync';

/** Der Teil von `ipcMain`, den der Sync braucht. */
export interface SyncIpcMain {
  handle(
    channel: string,
    listener: (event: { readonly sender: { readonly id: number } }, options?: unknown) => unknown,
  ): void;
}

export interface SyncIpcOptions {
  readonly ipcMain: SyncIpcMain;
  /** Der offene Vault eines Fensters. Der Renderer nennt nie selbst einen Ordner. */
  readonly vaultOf: (senderId: number) => FsVaultAdapter | null;
  readonly creationTimes?: CreationTimes;
  readonly gitHubCredentials?: () => Promise<Record<string, string>>;
  /** Siehe `GitSyncOptions.exclude`. */
  readonly exclude?: readonly string[];
  /** Austauschbar für Tests. */
  readonly create?: (root: string) => VaultSyncTransport;
}

/**
 * Verbindet den Sync mit dem Renderer. Zu jedem geöffneten Vault gehört ein eigener Abgleich:
 * Wechselt der Vault dazwischen, ist im neuen nichts vorbereitet, und die Schritte lehnen ab.
 */
export function registerSyncIpc(options: SyncIpcOptions): void {
  const create =
    options.create ??
    ((root: string) =>
      new GitSync({
        root,
        device: hostname(),
        creationTimes: options.creationTimes,
        gitHubCredentials: options.gitHubCredentials,
        exclude: options.exclude,
      }));
  const running = new WeakMap<FsVaultAdapter, VaultSyncTransport>();
  const syncOf = (senderId: number): VaultSyncTransport => {
    const vault = options.vaultOf(senderId);
    if (!vault) throw new Error(t('git.noVault'));
    const sync = running.get(vault) ?? create(vault.root);
    running.set(vault, sync);
    return sync;
  };
  for (const step of ['target', 'prepare', 'apply', 'publish', 'unlock'] as const) {
    options.ipcMain.handle(SYNC_CHANNELS[step], async ({ sender }, options) => {
      try {
        const isUnattended = (options as SyncStepOptions | null | undefined)?.isUnattended === true;
        return await syncOf(sender.id)[step]({ isUnattended });
      } catch (error) {
        // Electron reicht nur die Meldung weiter; die Ausgabe von Git bleibt hier in der Konsole.
        console.error(`Sync gescheitert (${step}):`, error);
        throw error;
      }
    });
  }
}
