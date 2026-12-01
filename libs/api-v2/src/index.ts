/**
 * @mycel/api-v2: die eigene Plugin-API (Bauplan 1, Grundsatz 3).
 *
 * Eigene Funktionen (Dateibaum, Suche, Graph …) sind interne Plugins auf dieser API; die
 * Kompatibilitätsschicht bildet Obsidian-Aufrufe darauf ab. Ohne Angular, ohne Node.
 */
export {
  EMPTY_VIEW_TYPE,
  MemoryVaultAdapter,
  normalizePath,
  type LeafMode,
  type SplitDirection,
  type VaultAdapter,
  type VaultEntryStat,
  type ViewState,
  type WindowBounds,
} from '@mycel/core';
export {
  CommandRegistry,
  DuplicateCommandError,
  type CommandDefinition,
} from './commands/command-registry';
export {
  DEFAULT_SAVE_DELAY_MS,
  MARKDOWN_VIEW_TYPE,
  MarkdownView,
  type MarkdownViewOptions,
} from './editor/markdown-view';
export { SHARED_EDITOR_MODULES } from './editor/shared-editor-modules';
export { IconRegistry, PLACEHOLDER_ICON } from './icons/icon-registry';
export { Menu, type MenuItemOptions } from './menu/menu';
export {
  DisposableGroup,
  DisposeError,
  toDisposable,
  type Disposable,
} from './lifecycle/disposable';
export { ContributionList } from './workbench/contribution-list';
export {
  Workbench,
  type SettingTabContribution,
  type WorkbenchOptions,
} from './workbench/workbench';
export { EmptyView, MissingView } from './views/builtin-views';
export { BaseView, type ViewFactory, type WorkspaceView } from './views/view';
export { ViewRegistry } from './views/view-registry';
export { Workspace, type WorkspaceEvent, type WorkspaceOptions } from './workspace/workspace';
export { WorkspaceLeaf } from './workspace/workspace-leaf';
export type {
  DockSnapshot,
  LeafSnapshot,
  SplitSnapshot,
  TabsSnapshot,
  WindowSnapshot,
  WorkspaceSnapshot,
} from './workspace/workspace-snapshot';
