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
  type MarkdownViewMode,
  type MarkdownViewOptions,
} from './editor/markdown-view';
export {
  createLinkOpener,
  type LinkOpenerOptions,
  type SubpathTarget,
} from './markdown/link-opener';
export { MarkdownPreview, type MarkdownPreviewOptions } from './markdown/markdown-preview';
export {
  createDocId,
  MarkdownRenderService,
  type LinkOpener,
  type MarkdownRenderServiceOptions,
  type RenderOwner,
  type ResourceUrl,
  type SectionContext,
} from './markdown/markdown-render-service';
export {
  CODE_BLOCK_SORT_ORDER,
  codeBlockProcessor,
  DuplicateCodeBlockError,
  PostProcessorRegistry,
  type CodeBlockHandler,
  type PostProcessor,
  type PostProcessorContext,
  type RenderChild,
  type SectionInfo,
} from './markdown/post-processors';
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
