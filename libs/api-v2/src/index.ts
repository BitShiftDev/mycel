/**
 * @mycel/api-v2: die eigene Plugin-API (Bauplan 1, Grundsatz 3).
 *
 * Eigene Funktionen (Dateibaum, Suche, Graph …) sind interne Plugins auf dieser API; die
 * Kompatibilitätsschicht bildet Obsidian-Aufrufe darauf ab. Ohne Angular, ohne Node.
 */
export type { MergeResult, RemoteReply, RemoteTarget } from '@mycel/core';
export {
  Bookmarks,
  countNote,
  countText,
  deviceKind,
  EMPTY_VIEW_TYPE,
  flattenBookmarks,
  getAllTags,
  graphOptionsFromJson,
  isFileBookmark,
  isFolderBookmark,
  isGroupBookmark,
  isSearchBookmark,
  isUrlBookmark,
  iterateCacheRefs,
  iterateRefs,
  readingMinutes,
  getLinkpath,
  isHiddenPath,
  keepMine,
  MemoryVaultAdapter,
  mergeText,
  MetadataCache,
  normalizeLineEndings,
  normalizePath,
  parseFrontMatterAliases,
  parseFrontMatterEntry,
  parseFrontMatterStringArray,
  parseFrontMatterTags,
  parseLinktext,
  REMOTE_CHANNELS,
  REMOTE_METHODS,
  prepareFuzzySearch,
  prepareSimpleSearch,
  resolveSubpath,
  resourceBaseUrl,
  textChanges,
  resourceUrl,
  snippetPath,
  snippetsFolder,
  sortSearchResults,
  stripHeading,
  stripHeadingForLink,
  themeCssPath,
  themesFolder,
  Vault,
  VaultConfig,
  VaultFile,
  VaultFolder,
  type AppearanceSettings,
  type DeviceKind,
  type ColorTheme,
  type BookmarkItem,
  type BookmarkPlace,
  type CachedMetadata,
  type FileBookmark,
  type FolderBookmark,
  type FootnoteCache,
  type FootnoteRefCache,
  type GroupBookmark,
  type HeadingCache,
  type NewBookmark,
  type SearchBookmark,
  type TextChange,
  type TextCounts,
  type UrlBookmark,
  type ThemeInfo,
  type ThemeManifest,
  type ThemeMode,
  type Loc,
  type Pos,
  type SectionCache,
  type LayoutLeaf,
  type LayoutRootSide,
  type LayoutSplit,
  type LayoutTabs,
  type LayoutWindow,
  type LeafMode,
  type LinkCounts,
  type LinkReference,
  type MetadataEvent,
  type OutgoingLink,
  type PropertyInfo,
  type PropertyType,
  type ReferenceCache,
  type SubpathResult,
  type VaultEntry,
  type VaultEvent,
  type VaultFileStat,
  type SearchFunction,
  type SearchMatches,
  type SearchMatchPart,
  type SearchResult,
  type SearchResultContainer,
  type SplitDirection,
  type VaultAdapter,
  type VaultChange,
  type VaultEntryStat,
  type ViewState,
  type WindowBounds,
  type WorkspaceLayout,
} from '@mycel/core';
export { isSecretId } from '@mycel/core';
// Plugins aus Releases auf GitHub (Bauplan 9.2, Zeile 4); die Kompatibilitätsschicht sieht core
// nur über API v2.
export {
  describeError,
  describePluginReleaseError,
  formatGitHubRepo,
  parseGitHubRepo,
  type GitHubRepo,
  type PluginRelease,
  type PluginReleaseError,
  type PluginReleaseResult,
} from '@mycel/core';
export {
  clickableTokenAt,
  extractMetadata,
  getFrontMatterInfo,
  parseYaml,
  sanitizeToFragment,
  setSpellcheckEverywhere,
  stringifyYaml,
  updateFrontMatter,
  type ClickableToken,
  type FoldInfo,
  type FoldRange,
  type FrontMatterInfo,
} from '@mycel/markdown';
export {
  CANVAS_EXTENSION,
  CANVAS_VIEW_TYPE,
  CanvasView,
  type CanvasViewOptions,
} from './canvas/canvas-view';
export { createCanvasFile, followCanvasRenames, VAULT_FILE_DRAG_TYPE } from './canvas/canvas-files';
export type { CanvasBoard } from './canvas/canvas-board';
export type { CanvasController } from './canvas/canvas-controller';
export {
  CommandRegistry,
  DuplicateCommandError,
  type CommandDefinition,
} from './commands/command-registry';
export {
  ActiveEditor,
  type ActiveEditorEvent,
  type ActiveEditorOptions,
  type EditorRange,
} from './editor/active-editor';
export { insertInCell } from './editor-tools/edit-cell';
export { cellFieldOf, lastCellFieldOf, placeInCell } from './editor/cell-field';
export { markdownEditingExtensions } from './editor/editing-extensions';
export {
  EditorContextMenu,
  type EditorMenuContext,
  type EditorMenuContributor,
  type SpellMenuActions,
} from './editor/editor-context-menu';
export { focusEditor } from './editor/focus-editor';
export { EditorExtensionRegistry, type EditorExtensionSource } from './editor/editor-extensions';
export {
  anchorAt,
  chooseWithTab,
  EditorSuggest,
  EditorSuggestRegistry,
  type EditorSuggestContext,
  type EditorSuggestHost,
  type EditorSuggestProvider,
  type EditorSuggestSource,
  type EditorSuggestTrigger,
} from './editor/editor-suggest';
export {
  FOLD_STORE_LIMIT,
  FoldStore,
  type FoldStorage,
  type FoldStoreOptions,
} from './editor/fold-store';
export {
  DEFAULT_SAVE_DELAY_MS,
  EDITOR_HOVER_SOURCE,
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
  PREVIEW_HOVER_SOURCE,
  type FileEmbed,
  type LinkOpener,
  type MarkdownRenderServiceOptions,
  type RenderOwner,
  type ResourceUrl,
  type SectionContext,
  type TagOpener,
  type RenderOptions,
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
export {
  HoverLinks,
  watchInternalLinkHover,
  type HoverLinkEvent,
  type HoverLinkSource,
  type HoverParent,
  type PopoverHandle,
} from './hover/hover-links';
export {
  DEFAULT_WAIT_MS,
  HIDE_DELAY_MS,
  HoverPopover,
  placePopover,
  type HoverPopoverOptions,
  type PopoverAnchor,
  type PopoverPoint,
  type PopoverState,
} from './hover/hover-popover';
export { IconRegistry, PLACEHOLDER_ICON } from './icons/icon-registry';
export {
  detectMac,
  formatHotkey,
  hotkeyId,
  keyContextOf,
  matchesHotkey,
  normalizeKey,
  type Hotkey,
  type KeyContext,
  type Modifier,
} from './keymap/hotkey';
export { Keymap, type KeymapOptions } from './keymap/keymap';
export {
  Tooltips,
  TOOLTIP_DELAY,
  TOOLTIP_FOCUS_DELAY,
  TOOLTIP_GRACE,
  type TooltipDisplayOptions,
  type TooltipPlacement,
  type TooltipsOptions,
} from './tooltip/tooltips';
export {
  ImageZoom,
  galleryOf,
  zoomableImage,
  type ImageZoomOptions,
  type OpenImageViewer,
} from './image-viewer/image-zoom';
export { Scope, type KeyHandler, type KeyListener } from './keymap/scope';
export { ModalFrame, type ModalFrameOptions } from './modal/modal-frame';
export { PromptModal, type PromptModalHost } from './suggest/prompt-modal';
export { renderMatches, renderResults } from './suggest/render-matches';
export {
  SuggestPopover,
  type AnchorRect,
  type SuggestPopoverOptions,
} from './suggest/suggest-popover';
export {
  renderInstructions,
  SuggestPrompt,
  type Instruction,
  type SuggestPromptOptions,
} from './suggest/suggest-prompt';
export { SuggestionList, type SuggestionListOptions } from './suggest/suggestion-list';
export { Menu, type MenuItemOptions } from './menu/menu';
export {
  DEFAULT_NOTICE_DURATION,
  noticeContainer,
  showNotice,
  type NoticeAction,
  type NoticeHandle,
  type NoticeOptions,
} from './notice/notice';
export {
  FILE_PROPERTIES_VIEW_TYPE,
  FilePropertiesView,
  type FilePropertiesViewOptions,
} from './properties/file-properties-view';
export { findFrontmatterBlock, type FrontmatterBlock } from './properties/frontmatter-block';
export {
  Properties,
  PROPERTY_TYPE_INFO,
  propertyTypeInfo,
  SELECTABLE_PROPERTY_TYPES,
  type PropertiesDisplay,
  type PropertiesOptions,
  type PropertyMenuContributor,
  type PropertyTypeInfo,
} from './properties/properties';
export {
  PropertiesEditor,
  type FrontmatterData,
  type FrontmatterUpdate,
  type PropertiesEditorOptions,
  type PropertyLinks,
} from './properties/properties-editor';
export {
  DisposableGroup,
  DisposeError,
  toDisposable,
  type Disposable,
} from './lifecycle/disposable';
export { orderedSettingTabs } from './settings/setting-sections';
export { SettingsModal } from './settings/settings-modal';
export {
  LazySettingTab,
  type LazySettingTabOptions,
  type SettingTabView,
} from './settings/lazy-setting-tab';
export {
  addButton,
  addDropdown,
  addTextInput,
  addToggle,
  createSettingRow,
  type SettingRow,
  type SettingRowOptions,
} from './settings/setting-row';
export { hexToHsl, hslToHex, type AccentHsl } from './appearance/accent-color';
export {
  Appearance,
  APPEARANCE_STYLE_ATTRIBUTE,
  applyDefaultAppearance,
  dropRememberedLook,
  keepLook,
  DESIGN_CLASS,
  type AppearanceOptions,
  type FontKind,
} from './appearance/appearance';
export {
  APPEARANCE_TAB_ID,
  appearanceSettingTab,
  type AppearanceTabOptions,
} from './appearance/lazy-appearance-tab';
export { ContributionList } from './workbench/contribution-list';
export { Popouts, type PopoutEvent } from './workbench/popouts';
export {
  Workbench,
  type SettingTabContribution,
  type SettingTabGroup,
  type WorkbenchOptions,
  type SettingsDialog,
  type FilePrompts,
  type SavedWorkspacesAccess,
  type SystemShell,
} from './workbench/workbench';
export type { LanguageControl } from './appearance/language-row';
export { PROFILE_TAB_ID, profileSettingTab } from './profile/lazy-profile-tab';
export type { ProfileControl } from './profile/profile-tab';
export {
  createMascot,
  MASCOT_CLASS,
  MASCOT_HEIGHT,
  MASCOT_HIDDEN_CLASS,
  MASCOT_LARGE_HEIGHT,
  MASCOT_LARGE_WIDTH,
  MASCOT_STORAGE_KEY,
  MASCOT_WIDTH,
  MascotSetting,
  mascotFile,
  mascotUrl,
  prefersReducedMotion,
  setMascotPose,
  type MascotOptions,
  type MascotPose,
  type MascotScale,
  type MascotVariant,
} from './mascot/mascot';
export { EmptyView, MissingView, type EmptyViewContent } from './views/builtin-views';
export {
  createNewTabContent,
  newTabText,
  type NewTabCommand,
  type NewTabOptions,
  type NewTabState,
} from './views/new-tab';
export { BaseView, type ViewFactory, type WorkspaceView } from './views/view';
export { ViewRegistry } from './views/view-registry';
export {
  CALENDAR_VIEW_TYPE,
  FOLDER_PAGE_VIEW_TYPE,
  folderOfState,
  folderPageState,
  INBOX_VIEW_TYPE,
  MAP_VIEW_TYPE,
  TODAY_VIEW_TYPE,
} from './workspace/folder-page';
export { Workspace, type WorkspaceEvent, type WorkspaceOptions } from './workspace/workspace';
export { FileExplorerItem } from './file-explorer/file-explorer-item';
export {
  FILE_EXPLORER_HOVER_SOURCE,
  FILE_EXPLORER_VIEW_TYPE,
  FileExplorerView,
  renameInFileExplorer,
  revealInFileExplorer,
  type FileExplorerOptions,
} from './file-explorer/file-explorer-view';
export {
  FileMenus,
  type FileMenuContext,
  type FileMenuContributor,
  type FileMenuSource,
  type FilesMenuContext,
  type FilesMenuContributor,
} from './menu/file-menus';
export { placeElements } from './workbench/place-elements';
export { TabHeader, TRAIL_STRIP_CLASS, type TabHeaderState } from './workspace/tab-header';
export { WorkspaceLeaf } from './workspace/workspace-leaf';
export type {
  DockSnapshot,
  LeafSnapshot,
  SplitSnapshot,
  TabsSnapshot,
  TrailSnapshot,
  WindowSnapshot,
  WorkspaceSnapshot,
} from './workspace/workspace-snapshot';
export {
  insertTemplate,
  mergeTemplateProperties,
  prepareTemplate,
  type PreparedTemplate,
} from './templates/note-template';
export {
  adjacentDailyNote,
  createDailyNote,
  dailyNoteDate,
  dailyNotePath,
  dailyNoteSettingsFromJson,
  dailyNoteText,
  getDailyNote,
  DEFAULT_DAILY_NOTE_FORMAT,
  type DailyNoteSettings,
} from './templates/daily-notes';
export { expandTemplate, type TemplateContext } from './templates/template-variables';
export {
  DEFAULT_TEMPLATE_DATE_FORMAT,
  DEFAULT_TEMPLATE_TIME_FORMAT,
  findTemplateFile,
  insertionContext,
  listTemplateFiles,
  normalizeFolder,
  templatesSettingsFromJson,
  type TemplatesSettings,
} from './templates/templates-settings';
export {
  BASE_EXTENSION,
  BASES_VIEW_TYPE,
  BaseFileView,
  type BaseFileViewOptions,
} from './bases/base-view';
export { createBaseCodeBlock, createBaseEmbed, type BaseEmbedOptions } from './bases/base-embed';
export { createBaseFile } from './bases/base-files';
export { createBasesEnvironment, type BasesEnvironmentOptions } from './bases/bases-environment';
export type { BaseViewer } from './bases/base-viewer';
export { PDF_EXTENSION, PDF_VIEW_TYPE, PdfView, type PdfViewOptions } from './pdf/pdf-view';
export { parsePdfSubpath, pdfPageLink, type PdfTarget } from './pdf/pdf-subpath';
export type { PdfZoom } from './pdf/pdf-layout';
export type { PdfViewer } from './pdf/pdf-viewer';
export { embeddedPdfViewer } from './pdf/embedded-pdf-viewer';
export type {
  PdfDocumentProxy,
  PdfJsApi,
  PdfLoadingTask,
  PdfPageProxy,
  PdfTextItem,
} from './libraries/pdf-types';
export {
  ExternalLibraries,
  type ExternalLibrariesOptions,
  type MathJaxApi,
  type MermaidApi,
  type PrismApi,
} from './libraries/external-libraries';
export type { ScriptLoader, ScriptOptions } from './libraries/script-loader';
export {
  entrySize,
  markdownViewsOf,
  readCurrent,
  saveOpenEditors,
  UNDO_SNAPSHOT_LIMIT,
  VaultChanges,
} from './editor/vault-changes';
export { confirmDialog, type ConfirmDialogOptions } from './modal/confirm-dialog';
export { openSearch, SEARCH_VIEW_TYPE, type SearchAccess } from './search/open-search';
export { EXPLORER_DRAG_TYPE } from './file-explorer/file-explorer-drag';
export { FileActions, type FileActionsOptions } from './file-explorer/file-actions';
export {
  DEFAULT_FILE_VISIBILITY,
  FILE_EXPLORER_CONFIG_ID,
  FileVisibility,
  fileVisibilityFromJson,
  normalizeExtension,
  type FileVisibilityOptions,
  type FileVisibilitySettings,
  type VaultExtension,
} from './file-explorer/file-visibility';
export {
  FILE_VISIBILITY_TAB_ID,
  fileVisibilitySettingTab,
} from './file-explorer/lazy-file-visibility-tab';
export {
  HeadingRename,
  HeadingRenameSettings,
  type HeadingRenameOptions,
} from './file-explorer/heading-rename';
export { entryLabel, sortedChildren } from './file-explorer/sort-entries';
export { fileNameForTitle, firstHeadingText, headingFileName } from './file-explorer/heading-title';
export { IMAGE_TYPES, isMediaExtension } from './markdown/media-types';
export { completeTaskInText, toggleTaskInText } from './markdown/toggle-task';
export {
  availableChildPath,
  childPath,
  entryNameProblem,
  isLinkable,
  nameProblemIn,
} from './file-explorer/entry-names';
export {
  FileOperations,
  isInside,
  topLevelEntries,
  type FileOperationsHost,
  type OperationResult,
  type TrashResult,
} from './file-explorer/file-operations';
export { MoveTargetModal, rankFolders } from './file-explorer/move-target-modal';
export {
  collapseDiff,
  DEFAULT_FILE_RECOVERY_SETTINGS,
  diffLines,
  FileRecovery,
  fileRecoverySettingsFromJson,
  MemorySnapshotStorage,
  type DiffRow,
  type FileRecoverySettings,
  type RecoverableFile,
  type Snapshot,
  type SnapshotStorage,
} from '@mycel/core';
export { IndexedDbSnapshotStorage } from './recovery/indexed-db-snapshot-storage';
export {
  restoreAsCopy,
  restoreSnapshot,
  type RestoredSnapshot,
  type RestoreHost,
} from './recovery/restore-snapshot';
export {
  LayoutParseError,
  type LayoutJson,
  SavedWorkspaces,
  type SavedWorkspace,
} from '@mycel/core';
export {
  extractedNotePath,
  headingSectionAt,
  noteNameFromText,
  noteNameProblem,
} from './composer/composer-text';
export { extractSelection, mergeNotes } from './composer/lazy-note-composer';
export type {
  ComposeResult,
  ExtractOptions,
  ExtractTarget,
  NoteComposerHost,
} from './composer/note-composer';
export {
  noteComposerSettingsFromJson,
  type NoteComposerSettings,
  type ReplacementText,
} from './composer/note-composer-settings';
export { captureErrors, type ErrorSourceWindow } from './issue-report/capture-errors';
export {
  openIssueReportDialog,
  type IssueReportDialog,
  type IssueReportDialogOptions,
} from './issue-report/issue-report-dialog';
export type {
  IssueReporter,
  IssueReportRequest,
  IssueReportSource,
} from './issue-report/issue-reporter';
export type { IssueReportPlugin, IssueReportSection } from '@mycel/core';
export { createDrawioEmbed } from './drawio/drawio-embed';
export { DRAWIO_EXTENSION, DRAWIO_VIEW_TYPE, DrawioView } from './drawio/drawio-view';
export { buildPrintDocument } from './print/lazy-print-document';
