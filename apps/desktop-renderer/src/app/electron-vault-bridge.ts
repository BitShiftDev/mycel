import { VAULT_CHANNELS, type VaultChange, type VaultInfo } from '@mycel/core';
import type { VaultBridge } from '@mycel/ui';

/** Der Teil von Electrons `ipcRenderer`, den die Brücke braucht. */
interface IpcRendererLike {
  invoke(channel: string, ...args: unknown[]): Promise<unknown>;
  on(channel: string, listener: (event: unknown, ...args: unknown[]) => void): unknown;
  removeListener(channel: string, listener: (event: unknown, ...args: unknown[]) => void): unknown;
}

/**
 * Holt `ipcRenderer` über das native `require` von Electron, am Angular-Bundler vorbei (Bauplan
 * 4.1, Regel 6). Im Browser oder in Unit-Tests gibt es kein `require`; dann `null`.
 */
export function createElectronVaultBridge(): VaultBridge | null {
  const nodeRequire = (globalThis as { require?: (id: string) => unknown }).require;
  if (typeof nodeRequire !== 'function') return null;
  const { ipcRenderer } = nodeRequire('electron') as { ipcRenderer: IpcRendererLike };

  return {
    open: async (path?: string) =>
      (await ipcRenderer.invoke(VAULT_CHANNELS.open, path)) as VaultInfo | null,
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    onChanged(listener) {
      const handler = (_event: unknown, changes: unknown) => listener(changes as VaultChange[]);
      ipcRenderer.on(VAULT_CHANNELS.changed, handler);
      return () => ipcRenderer.removeListener(VAULT_CHANNELS.changed, handler);
    },
  };
}
