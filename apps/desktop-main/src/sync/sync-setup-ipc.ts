import { t } from '@mycel/i18n';
import { SYNC_SETUP_CHANNELS } from '@mycel/core';
import type { FsVaultAdapter } from '../vault/fs-vault-adapter';
import { GitSetup } from './git-setup';
import type { GitHubLogin } from './github-login';
import type { SyncIpcMain } from './sync-ipc';

export interface SyncSetupIpcOptions {
  readonly ipcMain: SyncIpcMain;
  readonly vaultOf: (senderId: number) => FsVaultAdapter | null;
  readonly login: GitHubLogin;
}

/** Verbindet Einrichtung und Anmeldung mit dem Renderer. Tokens gehen nie über IPC. */
export function registerSyncSetupIpc({ ipcMain, vaultOf, login }: SyncSetupIpcOptions): void {
  const setups = new WeakMap<FsVaultAdapter, GitSetup>();
  const setupOf = (senderId: number): GitSetup => {
    const vault = vaultOf(senderId);
    if (!vault) throw new Error(t('git.noVault'));
    const setup = setups.get(vault) ?? new GitSetup(vault.root, login);
    setups.set(vault, setup);
    return setup;
  };
  const handle = (
    channel: string,
    run: (senderId: number, value: unknown) => Promise<unknown>,
  ): void =>
    ipcMain.handle(channel, async ({ sender }, value) => {
      try {
        return await run(sender.id, value);
      } catch (error) {
        console.error(`Sync-Einrichtung gescheitert (${channel}):`, error);
        throw error;
      }
    });
  const text = (value: unknown): string => {
    if (typeof value !== 'string') throw new Error(t('git.addressMissing'));
    return value;
  };
  handle(SYNC_SETUP_CHANNELS.status, (id) => setupOf(id).status());
  handle(SYNC_SETUP_CHANNELS.probe, (id, value) => setupOf(id).probe(text(value)));
  handle(SYNC_SETUP_CHANNELS.connect, (id, value) => setupOf(id).connect(text(value)));
  handle(SYNC_SETUP_CHANNELS.startLogin, () => login.start());
  handle(SYNC_SETUP_CHANNELS.finishLogin, () => login.finish());
  handle(SYNC_SETUP_CHANNELS.cancelLogin, async () => login.cancel());
  handle(SYNC_SETUP_CHANNELS.logout, () => login.logout());
}
