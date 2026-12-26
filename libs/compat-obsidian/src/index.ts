/**
 * @mycel/compat-obsidian: Kompatibilitätsschicht und Plugin-Loader (Bauplan 6).
 *
 * Gibt sich für Community-Plugins als Modul `obsidian` aus und bildet jeden Aufruf auf
 * `@mycel/api-v2` ab. Implementiert wird nur gegen öffentliche Quellen (`obsidian.d.ts`,
 * Entwicklerdoku, offene Plugin-Quelltexte); siehe CONTRIBUTING.md.
 */
export { App, type AppServices } from './api/app';
export { Commands } from './api/commands';
export {
  CommunityPlugins,
  type CommunityPluginDiagnostics,
  type CommunityPluginInfo,
  type CommunityPluginsDiagnostics,
  type CommunityPluginsOptions,
  LOAD_WAIT_MS,
  type PluginTrust,
  type PluginUninstallResult,
  type SlowLoadEvent,
} from './community/community-plugins';
export { COMMUNITY_PLUGINS_TAB_ID, CommunityPluginsTab } from './community/community-plugins-tab';
export {
  analyzePluginSource,
  CAPABILITY_LABELS,
  type PluginCapability,
} from './community/plugin-analysis';
export { confirmCommunityPlugins, type TrustPromptPlugin } from './community/trust-prompt';
export { confirmPluginInstall, type InstallPromptAnswer } from './community/install-prompt';
export {
  checkPluginUpdate,
  preparePluginInstall,
  type InstalledPluginState,
  type PluginInstallPlan,
  type PluginReleaseSource,
  type PluginUpdate,
  type PluginUpdateCheck,
  type PreparedInstall,
} from './community/plugin-install';
export { PLUGIN_SOURCES_FILE, PluginSources, type PluginSource } from './community/plugin-sources';
export { Component } from './api/component';
export { Events, type EventRef } from './api/events';
export {
  MarkdownPreviewRenderer,
  MarkdownRenderChild,
  MarkdownRenderer,
  type MarkdownPostProcessor,
  type MarkdownPostProcessorContext,
  type MarkdownSectionInformation,
} from './api/markdown';
export { openFileUrls } from './api/file-url';
export { NotSupportedError } from './api/not-supported';
export { detectPlatform, Platform, type PlatformInfo } from './api/platform';
export {
  Plugin,
  pluginRegistrations,
  type Command,
  type PluginManifest,
  type PluginRegistrations,
} from './api/plugin';
export {
  protocolHandler,
  type ObsidianProtocolData,
  type ObsidianProtocolHandler,
} from './api/protocol-handlers';
export { createMemorySecretBackend, SecretStorage, type SecretBackend } from './api/secret-storage';
export { COMPAT_API_VERSION, compareVersions, requireApiVersion } from './api/version';
export { installDomExtensions } from './dom/dom-extensions';
export { CodeMirrorEditor, type EditorViewSource } from './editor/codemirror-editor';
export {
  Editor,
  type EditorChange,
  type EditorCommandName,
  type EditorPosition,
  type EditorRange,
  type EditorRangeOrCaret,
  type EditorScrollInfo,
  type EditorSelection,
  type EditorSelectionOrCaret,
  type EditorTransaction,
} from './editor/editor';
export {
  editorEditorField,
  editorInfoField,
  editorLivePreviewField,
  editorViewField,
  type MarkdownFileInfo,
} from './editor/editor-fields';
export { evaluateCommonJs } from './loader/evaluate-common-js';
export { PluginManifestError, parseEnabledPlugins, parseManifest } from './loader/manifest';
export {
  PluginLoadCancelledError,
  PluginLoadError,
  PluginLoader,
  type PluginLoadResult,
  type PluginLoaderOptions,
} from './loader/plugin-loader';
export {
  createPluginRequire,
  PluginModuleNotFoundError,
  type ModuleRequire,
  type PluginRequireOptions,
} from './loader/plugin-require';
export { createObsidianModule, type ObsidianModuleOptions } from './obsidian-module';
export { AbstractInputSuggest } from './ui/abstract-input-suggest';
export {
  EditorSuggest,
  EditorSuggests,
  editorSuggestProvider,
  type EditorSuggestContext,
  type EditorSuggestTriggerInfo,
} from './ui/editor-suggest';
export { Notice } from './ui/notice';
export { PopoverSuggest } from './ui/popover-suggest';
export { FuzzySuggestModal, SuggestModal, type FuzzyMatch } from './ui/suggest-modal';
export {
  FileSystemAdapter,
  type DataAdapter,
  type DataWriteOptions,
  type ListedFiles,
  type Stat,
} from './vault/data-adapter';
export { FileManager, type NewNoteOptions } from './vault/file-manager';
export { TAbstractFile, TFile, TFolder } from './vault/files';
export { MetadataCache } from './vault/metadata-cache';
export { Vault, type VaultOptions } from './vault/vault';
export { InternalView } from './workspace/internal-view';
export {
  MarkdownEditView,
  MarkdownPreviewView,
  MarkdownView,
  type MarkdownSubView,
} from './workspace/markdown-view';
export { EditableFileView, TextFileView } from './workspace/text-file-view';
export { FileView, ItemView, View, type ViewStateResult } from './workspace/view';
export { PluginViewHost, type ViewCreator } from './workspace/view-host';
export { Workspace, type PaneType, type WorkspaceOptions } from './workspace/workspace';
export { WorkspaceLeaf, type OpenViewState, type ViewState } from './workspace/workspace-leaf';
export {
  requestUrl,
  setHttpTransport,
  type HttpTransport,
  type HttpTransportRequest,
  type HttpTransportResponse,
} from './api/request-url';
