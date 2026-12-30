import {
  hostIpc,
  UPDATE_CHANNELS,
  VAULT_CHANNELS,
  type CloseReport,
  type RecentVault,
  type VaultChange,
  type VaultInfo,
  type VaultOpenMode,
} from '@mycel/core';
import type { VaultBridge } from '@mycel/ui';

/** Verbindet die Oberfläche mit dem Unterbau; `null` im Browser und in Unit-Tests. */
export function createElectronVaultBridge(): VaultBridge | null {
  const ipcRenderer = hostIpc();
  if (!ipcRenderer) return null;

  return {
    choose: async (mode: VaultOpenMode) =>
      (await ipcRenderer.invoke(VAULT_CHANNELS.choose, mode)) as string | null,
    open: async (path) => (await ipcRenderer.invoke(VAULT_CHANNELS.open, path)) as VaultInfo,
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    onChanged(listener) {
      const handler = (_event: unknown, changes: unknown) => listener(changes as VaultChange[]);
      ipcRenderer.on(VAULT_CHANNELS.changed, handler);
      return () => ipcRenderer.removeListener(VAULT_CHANNELS.changed, handler);
    },
    recent: async () => (await ipcRenderer.invoke(VAULT_CHANNELS.recent)) as RecentVault[],
    forgetRecent: async (path) =>
      void (await ipcRenderer.invoke(VAULT_CHANNELS.forgetRecent, path)),
    restoreRecent: async (vault) =>
      void (await ipcRenderer.invoke(VAULT_CHANNELS.restoreRecent, vault)),
    reveal: async (path) => void (await ipcRenderer.invoke(VAULT_CHANNELS.reveal, path)),
    openInSystem: async (path) =>
      void (await ipcRenderer.invoke(VAULT_CHANNELS.openInSystem, path)),
    onCloseRequest(handler) {
      const listener = () => {
        // Auch ein Absturz im Handler muss das Fenster freigeben, sonst wartet der Main-Prozess.
        handler()
          .catch((error: unknown): CloseReport => ({
            error: error instanceof Error ? error.message : String(error),
          }))
          .then((report) => ipcRenderer.send(VAULT_CHANNELS.closeReady, report));
      };
      ipcRenderer.on(VAULT_CHANNELS.closeRequest, listener);
      return () => ipcRenderer.removeListener(VAULT_CHANNELS.closeRequest, listener);
    },
    reportCloseProgress: () => ipcRenderer.send(VAULT_CHANNELS.closeProgress),
    onUpdateChanged(listener) {
      const handler = (_event: unknown, state: unknown) => listener(state);
      ipcRenderer.on(UPDATE_CHANNELS.changed, handler);
      return () => ipcRenderer.removeListener(UPDATE_CHANNELS.changed, handler);
    },
  };
}
