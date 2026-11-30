import type { VaultAdapter, VaultEntryStat } from './vault-adapter';
import { VAULT_CHANNELS, type VaultMethod } from './vault-ipc';

/** Schickt eine Anfrage an den Main-Prozess, etwa `ipcRenderer.invoke`. */
export type IpcInvoke = (channel: string, ...args: unknown[]) => Promise<unknown>;

/**
 * {@link VaultAdapter} für den Renderer: Jeder Aufruf geht über IPC an den Dateisystem-Adapter im
 * Main-Prozess (Bauplan 4.1, Regel 6). Kennt `electron` nicht; `invoke` kommt von außen.
 */
export class IpcVaultAdapter implements VaultAdapter {
  constructor(private readonly invoke: IpcInvoke) {}

  read(path: string): Promise<string> {
    return this.call('read', path);
  }

  readBinary(path: string): Promise<ArrayBuffer> {
    return this.call('readBinary', path);
  }

  write(path: string, data: string): Promise<void> {
    return this.call('write', path, data);
  }

  writeBinary(path: string, data: ArrayBuffer): Promise<void> {
    return this.call('writeBinary', path, data);
  }

  stat(path: string): Promise<VaultEntryStat | null> {
    return this.call('stat', path);
  }

  list(folder: string): Promise<{ readonly files: string[]; readonly folders: string[] }> {
    return this.call('list', folder);
  }

  mkdir(path: string): Promise<void> {
    return this.call('mkdir', path);
  }

  rename(from: string, to: string): Promise<void> {
    return this.call('rename', from, to);
  }

  trash(path: string): Promise<void> {
    return this.call('trash', path);
  }

  private async call<T>(method: VaultMethod, ...args: unknown[]): Promise<T> {
    return (await this.invoke(VAULT_CHANNELS.call, method, args)) as T;
  }
}
