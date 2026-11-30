/**
 * @mycel/core: Vault, MetadataCache, Workspace-Modell.
 *
 * Reines TypeScript ohne Angular und ohne Electron (Bauplan 4.1, Regel 2). Läuft im Renderer
 * und im Worker; Dateizugriff kommt über einen {@link VaultAdapter} von außen.
 */
export { normalizePath } from './vault/normalize-path';
export type { VaultAdapter, VaultEntryStat } from './vault/vault-adapter';
