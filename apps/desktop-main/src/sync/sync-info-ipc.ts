import { t } from '@mycel/i18n';
import { SYNC_INFO_CHANNELS, type VaultSyncInfo } from '@mycel/core';
import { hostname } from 'node:os';
import type { FsVaultAdapter } from '../vault/fs-vault-adapter';
import { GitSyncInfo } from './git-info';
import type { SyncIpcMain } from './sync-ipc';

export interface SyncInfoIpcOptions {
  readonly ipcMain: SyncIpcMain;
  /** Der offene Vault eines Fensters. Der Renderer nennt nie selbst einen Ordner. */
  readonly vaultOf: (senderId: number) => FsVaultAdapter | null;
}

/** Verbindet die Auskünfte zum Sync mit dem Renderer. */
export function registerSyncInfoIpc({ ipcMain, vaultOf }: SyncInfoIpcOptions): void {
  const handle = (
    channel: string,
    run: (info: VaultSyncInfo, value: unknown) => Promise<unknown>,
  ): void =>
    ipcMain.handle(channel, async ({ sender }, value) => {
      try {
        const vault = vaultOf(sender.id);
        if (!vault) throw new Error(t('git.noVault'));
        return await run(new GitSyncInfo({ root: vault.root, device: hostname() }), value);
      } catch (error) {
        console.error(`Auskunft zum Sync gescheitert (${channel}):`, error);
        throw error;
      }
    });
  handle(SYNC_INFO_CHANNELS.place, (info) => info.place());
  handle(SYNC_INFO_CHANNELS.statistics, (info) => info.statistics());
  handle(SYNC_INFO_CHANNELS.setDevice, (info, name) => {
    if (typeof name !== 'string') throw new Error(t('git.nameMissing'));
    return info.setDevice(name);
  });
}
