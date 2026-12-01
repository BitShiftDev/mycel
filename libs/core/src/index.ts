/**
 * @mycel/core: Vault, MetadataCache, Workspace-Modell.
 *
 * Reines TypeScript ohne Angular und ohne Electron (Bauplan 4.1, Regel 2). Läuft im Renderer
 * und im Worker; Dateizugriff kommt über einen {@link VaultAdapter} von außen.
 */
export { Emitter, type Unsubscribe } from './events/emitter';
export { IpcVaultAdapter, type IpcInvoke } from './vault/ipc-vault-adapter';
export { MemoryVaultAdapter } from './vault/memory-vault-adapter';
export { normalizePath } from './vault/normalize-path';
export { isHiddenPath, Vault, type VaultEvent, type VaultOptions } from './vault/vault';
export type { VaultAdapter, VaultEntryStat } from './vault/vault-adapter';
export { VaultFile, VaultFolder, type VaultEntry, type VaultFileStat } from './vault/vault-entry';
export {
  isVaultMethod,
  VAULT_CHANNELS,
  VAULT_METHODS,
  type VaultChange,
  type VaultInfo,
  type VaultMethod,
} from './vault/vault-ipc';
export { LayoutParseError, type LayoutJson, type WindowJson } from './workspace/layout-json';
export {
  DEFAULT_DOCK_SIZE,
  DEFAULT_WINDOW_BOUNDS,
  EMPTY_VIEW_TYPE,
  LayoutDock,
  LayoutLeaf,
  LayoutSplit,
  LayoutTabs,
  LayoutWindow,
  type LayoutNode,
  type LayoutRootSide,
  type SplitDirection,
  type ViewState,
  type WindowBounds,
} from './workspace/layout-nodes';
export {
  WorkspaceLayout,
  type LayoutEvent,
  type LeafMode,
  type WorkspaceLayoutOptions,
} from './workspace/workspace-layout';
