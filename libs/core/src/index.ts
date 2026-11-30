/**
 * @mycel/core: Vault, MetadataCache, Workspace-Modell.
 *
 * Reines TypeScript ohne Angular und ohne Electron (Bauplan 4.1, Regel 2). Läuft im Renderer
 * und im Worker; Dateizugriff kommt über einen {@link VaultAdapter} von außen.
 */
export { IpcVaultAdapter, type IpcInvoke } from './vault/ipc-vault-adapter';
export { MemoryVaultAdapter } from './vault/memory-vault-adapter';
export { normalizePath } from './vault/normalize-path';
export type { VaultAdapter, VaultEntryStat } from './vault/vault-adapter';
export {
  isVaultMethod,
  VAULT_CHANNELS,
  VAULT_METHODS,
  type VaultChange,
  type VaultInfo,
  type VaultMethod,
} from './vault/vault-ipc';
