import { parseSecretVault, parseSecretWrite, SECRET_CHANNELS } from '@mycel/core';
import type { SecretStore } from './secret-store';

/** Der Teil von `ipcMain`, den die Brücke braucht. */
export interface SecretsIpcMain {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
}

/** Verbindet den Geheimnisspeicher mit dem Renderer (Bauplan 6.2: `app.secretStorage`). */
export function registerSecretsIpc(options: { ipcMain: SecretsIpcMain; store: SecretStore }): void {
  options.ipcMain.handle(SECRET_CHANNELS.load, (_event, vault) =>
    options.store.load(parseSecretVault(vault)),
  );
  options.ipcMain.handle(SECRET_CHANNELS.set, (_event, write) =>
    options.store.set(parseSecretWrite(write)),
  );
}
