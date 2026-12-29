/**
 * @mycel/core: Vault, MetadataCache, Workspace-Modell.
 *
 * Reines TypeScript ohne Angular und ohne Electron (Bauplan 4.1, Regel 2). Läuft im Renderer
 * und im Worker; Dateizugriff kommt über einen {@link VaultAdapter} von außen.
 */
export {
  BOOKMARKS_FILE,
  Bookmarks,
  flattenBookmarks,
  isFileBookmark,
  isFolderBookmark,
  isGroupBookmark,
  isSearchBookmark,
  isUrlBookmark,
  parseBookmarks,
  type BookmarkItem,
  type BookmarkItemBase,
  type BookmarkPlace,
  type BookmarksEvent,
  type BookmarksOptions,
  type FileBookmark,
  type FolderBookmark,
  type GroupBookmark,
  type NewBookmark,
  type SearchBookmark,
  type UrlBookmark,
} from './bookmarks/bookmarks';
export {
  listSnippets,
  listThemes,
  snippetPath,
  snippetsFolder,
  themeCssPath,
  themesFolder,
  type ThemeInfo,
  type ThemeManifest,
} from './config/css-files';
export {
  hotkeyBindingToJson,
  mergeHotkeyFiles,
  parseHotkeyBinding,
  parseHotkeyFile,
  type HotkeyBinding,
  type HotkeyModifier,
  type HotkeyTable,
} from './config/hotkeys';
export {
  COLOR_THEME_KEYS,
  colorThemesFromJson,
  normalizeHexColor,
  type ColorTheme,
  type ColorThemeColors,
  type ColorThemeKey,
} from './config/color-themes';
export {
  formerToJson,
  profilesFromJson,
  termProblems,
  type CheckedProfile,
  type OwnProfile,
  type ProfileProblem,
  type RejectedProfile,
  type StoredProfiles,
} from './config/profiles';
export {
  checkProfile,
  newColumnKey,
  newProfileKey,
  profileFromFile,
  profileToFile,
  profileToJson,
  type ImportedProfile,
} from './config/profile-draft';
export {
  appearanceFromJson,
  appearanceToJson,
  CORE_PLUGIN_CONFIG_IDS,
  DEFAULT_APPEARANCE,
  DEFAULT_CONFIG_DIR,
  DEFAULT_OWN_CONFIG_DIR,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  VaultConfig,
  type AppDesign,
  type AppearanceSettings,
  type ThemeMode,
  type VaultConfigOptions,
} from './config/vault-config';
export { describeError } from './errors/describe-error';
export { Emitter, type Unsubscribe } from './events/emitter';
export {
  graphLayoutRequest,
  isGraphLayoutRequest,
  isGraphLayoutResponse,
  WorkerGraphLayout,
  type GraphLayout,
  type GraphLayoutRequest,
  type GraphLayoutResponse,
} from './graph/graph-layout';
export {
  DEFAULT_GRAPH_OPTIONS,
  DEFAULT_LOCAL_GRAPH_OPTIONS,
  forcesFromOptions,
  GRAPH_NUMBER_RANGES,
  graphOptionsFromJson,
  localGraphOptionsFromJson,
  type GraphColor,
  type GraphColorGroup,
  type GraphForces,
  type GraphOptions,
  type LocalGraphOptions,
} from './graph/graph-options';
export type {
  BlockCache,
  CachedMetadata,
  CacheItem,
  EmbedCache,
  FootnoteCache,
  FootnoteRefCache,
  FrontMatterCache,
  FrontmatterLinkCache,
  HeadingCache,
  LinkCache,
  ListItemCache,
  Loc,
  Pos,
  Reference,
  ReferenceCache,
  ReferenceLinkCache,
  SectionCache,
  TagCache,
} from './metadata/cached-metadata';
export {
  getAllTags,
  parseFrontMatterAliases,
  parseFrontMatterEntry,
  parseFrontMatterStringArray,
  parseFrontMatterTags,
} from './metadata/frontmatter-values';
export { LinkResolver } from './metadata/link-resolver';
export { iterateCacheRefs, iterateRefs } from './metadata/references';
export {
  BUILTIN_PROPERTY_TYPES,
  collectProperties,
  convertPropertyValue,
  inferPropertyType,
  isListPropertyType,
  RESERVED_PROPERTY_TYPES,
  reservedPropertyType,
  type PropertyInfo,
  type PropertyType,
} from './properties/property-types';
export {
  resolveSubpath,
  type BlockSubpathResult,
  type FootnoteSubpathResult,
  type HeadingSubpathResult,
  type SubpathResult,
} from './metadata/subpath';
export {
  getLinkpath,
  parseLinktext,
  stripHeading,
  stripHeadingForLink,
} from './metadata/link-text';
export {
  isParseRequest,
  isParseResponse,
  type MessageEndpoint,
  type ParseRequest,
  type ParseResponse,
} from './metadata/metadata-protocol';
export { WorkerMetadataParser } from './metadata/worker-metadata-parser';
export {
  MetadataCache,
  type LinkCounts,
  type LinkReference,
  type MetadataCacheOptions,
  type MetadataEvent,
  type MetadataParser,
  type OutgoingLink,
} from './metadata/metadata-cache';
export {
  prepareFuzzySearch,
  prepareSimpleSearch,
  sortSearchResults,
  type SearchFunction,
  type SearchMatches,
  type SearchMatchPart,
  type SearchResult,
  type SearchResultContainer,
} from './search/fuzzy-search';
export {
  createInlineSearchBackend,
  WorkerSearchBackend,
  type SearchBackend,
} from './search/search-backend';
export {
  SearchEngine,
  type SearchExcerpt,
  type SearchHit,
  type SearchOptions,
  type TextRange,
} from './search/search-engine';
export {
  isSearchRequest,
  isSearchResponse,
  type SearchRequest,
  type SearchResponse,
} from './search/search-protocol';
export {
  parseSearchQuery,
  SearchQueryError,
  type SearchField,
  type SearchNode,
  type SearchRegion,
} from './search/search-query';
export { isPdf, VaultSearch } from './search/vault-search';
export {
  conflictPath,
  isConflictCopy,
  parseConflictPath,
  type ConflictName,
} from './merge/conflict-name';
export { normalizeLineEndings, textChanges, type TextChange } from './merge/line-diff';
export { keepMine, mergeText, type MergeResult } from './merge/merge-text';
export { openConflicts, type OpenConflict } from './merge/open-conflicts';
export { parseRepositoryAddress, type RepositoryAddress } from './sync/repository-address';
export {
  IpcVaultSyncInfo,
  SYNC_INFO_CHANNELS,
  SYNC_STATISTICS_DAYS,
  type SyncDevice,
  type SyncPlace,
  type SyncStatistics,
  type VaultSyncInfo,
} from './sync/sync-info';
export {
  IpcVaultSyncSetup,
  SYNC_SETUP_CHANNELS,
  type GitHubDeviceCode,
  type SyncProbe,
  type SyncSetupStatus,
  type VaultSyncSetup,
} from './sync/sync-setup';
export { syncVault, type SyncOptions, type SyncReport } from './sync/sync-vault';
export {
  IpcVaultSync,
  isOfflineError,
  isStaleLockError,
  SYNC_CHANNELS,
  offlineMessage,
  staleLockMessage,
  type SyncApplied,
  type SyncConflict,
  type SyncPrepared,
  type SyncSkipped,
  type SyncStepOptions,
  type SyncTarget,
  type VaultSyncTransport,
} from './sync/vault-sync';
export { IpcVaultAdapter, type IpcInvoke } from './vault/ipc-vault-adapter';
export { MemoryVaultAdapter } from './vault/memory-vault-adapter';
export { normalizePath } from './vault/normalize-path';
export { avoidReservedName, isReservedName } from './vault/reserved-names';
export { isExecutableFile } from './vault/system-open';
export {
  isHiddenPath,
  Vault,
  type VaultConflict,
  type VaultEvent,
  type VaultOptions,
} from './vault/vault';
export type { VaultAdapter, VaultEntryStat } from './vault/vault-adapter';
export { VaultFile, VaultFolder, type VaultEntry, type VaultFileStat } from './vault/vault-entry';
export {
  isVaultMethod,
  VAULT_CHANNELS,
  VAULT_METHODS,
  type CloseReport,
  type RecentVault,
  type VaultChange,
  type VaultInfo,
  type VaultMethod,
  type VaultOpenMode,
} from './vault/vault-ipc';
export { LayoutParseError, type LayoutJson, type WindowJson } from './workspace/layout-json';
export {
  renameLayoutPaths,
  SavedWorkspaces,
  WORKSPACES_FILE,
  type SavedWorkspace,
  type SavedWorkspacesOptions,
} from './workspace/saved-workspaces';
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
export {
  HTTP_CHANNELS,
  parseHttpRequest,
  type HttpRequest,
  type HttpResponse,
} from './http/http-ipc';
export {
  isSecretId,
  parseSecretVault,
  parseSecretWrite,
  SECRET_CHANNELS,
  type SecretSnapshot,
  type SecretWrite,
} from './secrets/secrets-ipc';
export {
  isAsyncRemoteTarget,
  parseRemoteCall,
  REMOTE_CHANNELS,
  REMOTE_METHODS,
  type RemoteCall,
  type RemoteReply,
  type RemoteTarget,
} from './remote/remote-ipc';
export {
  describePluginReleaseError,
  formatGitHubRepo,
  GITHUB_HOSTS,
  isGitHubHostUrl,
  isReleaseAssetUrl,
  parseGitHubRepo,
  parsePluginReleaseRequest,
  parseReleaseInfo,
  PLUGIN_ASSET_LIMITS,
  PLUGIN_RELEASE_CHANNELS,
  repoOfReleasePage,
  type GitHubRepo,
  type PluginAssetName,
  type PluginRelease,
  type PluginReleaseError,
  type PluginReleaseRequest,
  type PluginReleaseResult,
  type ReleaseInfo,
} from './plugin-release/plugin-release';
export { CONTENT_TYPES, contentTypeOf, isActiveContent } from './resource/content-types';
export {
  parseResourceUrl,
  RESOURCE_SCHEME,
  resourceBaseUrl,
  resourceUrl,
  type ResourceTarget,
} from './resource/resource-url';
export { countNote, countText, readingMinutes, type TextCounts } from './text/word-count';
export {
  collapseDiff,
  diffLines,
  type DiffGap,
  type DiffKind,
  type DiffLine,
  type DiffRow,
} from './text/line-diff';
export {
  DEFAULT_FILE_RECOVERY_SETTINGS,
  FileRecovery,
  fileRecoverySettingsFromJson,
  MAX_SNAPSHOT_LENGTH,
  RECOVERABLE_EXTENSIONS,
  type FileRecoveryOptions,
  type FileRecoverySettings,
  type RecoverableFile,
} from './recovery/file-recovery';
export {
  MemorySnapshotStorage,
  type Snapshot,
  type SnapshotKey,
  type SnapshotStorage,
} from './recovery/snapshot-storage';
export {
  parseTitleBarColors,
  TITLE_BAR_HEIGHT,
  WINDOW_CHANNELS,
  type TitleBarColors,
} from './window/window-chrome';
export {
  APP_CHANNELS,
  describeSystem,
  parseAppInfo,
  PROJECT_REPOSITORY,
  PROJECT_URL,
  type AppInfo,
} from './app-info/app-info';
export {
  isLanguageChoice,
  LANGUAGE_CHANNELS,
  languageOfSystem,
  type LanguageChoice,
  type LanguageState,
} from './language/app-language';
export {
  compareVersions,
  canDownloadUpdate,
  describeRejectedUpdate,
  describeUpdateCheckError,
  isPrereleaseVersion,
  isProjectReleasePage,
  isUpdateCheckDue,
  parseReleaseList,
  parseUpdateState,
  parseVersion,
  pickAvailableUpdate,
  PROJECT_RELEASES_API,
  shouldNotifyUpdate,
  UPDATE_CHANNELS,
  UPDATE_CHECK_INTERVAL_MS,
  type AvailableUpdate,
  type RejectedUpdate,
  type ReleaseListEntry,
  type UpdateCandidate,
  type UpdateCheckError,
  type UpdateCheckRequest,
  type UpdateCheckState,
  type UpdateState,
} from './app-update/app-update';
export {
  describeUpdateInstallError,
  formatMegabytes,
  parseUpdateInstallError,
  parseUpdateOutcome,
  releasePageUrl,
  type UpdateInstallError,
  type UpdateInstallState,
  type UpdateOutcome,
} from './app-update/update-install';
export {
  parseUpdateManifest,
  releaseFileUrl,
  selectUpdatePackage,
  UPDATE_APP_ID,
  UPDATE_MANIFEST_LIMIT,
  UPDATE_MANIFEST_NAME,
  UPDATE_SIGNATURE_LIMIT,
  UPDATE_SIGNATURE_NAME,
  UpdateRejected,
  type UpdateManifest,
  type UpdatePackage,
  type UpdateRejection,
} from './app-update/update-manifest';
export {
  contextMenuRequest,
  isLanguageCode,
  MAX_SPELL_SUGGESTIONS,
  MAX_SPELLCHECK_WORD_LENGTH,
  normalizeSpellWord,
  parseSpellcheckSettings,
  SPELLCHECK_CHANNELS,
  usableLanguages,
  type ContextMenuParamsLike,
  type DictionaryStatus,
  type SpellContextMenuRequest,
  type SpellcheckSettingsJson,
  type SpellcheckState,
} from './spellcheck/spellcheck';
export {
  ErrorLog,
  formatLogArguments,
  type ErrorLogEntry,
  type ErrorLogOptions,
} from './issue-report/error-log';
export {
  buildIssueReport,
  ISSUE_KINDS,
  issueKindInfo,
  issueKindLabel,
  issueUrl,
  type IssueKind,
  type IssueKindInfo,
  type IssueReportData,
  type IssueReportPlugin,
  type IssueReportSection,
} from './issue-report/issue-report';
export { redactPrivate, type RedactedFolder, type RedactOptions } from './issue-report/redact';
export { IpcPrinter, PRINT_CHANNELS, type PrintJob } from './print/print';
export {
  hostIpc,
  MOBILE_CHANNELS,
  MOBILE_HOST_KEY,
  mobileHost,
  deviceKind,
  type DeviceKind,
  type HostIpc,
  type MobileHost,
} from './host/host';
export { LAYOUT_FILE, MOBILE_LAYOUT_FILE } from './workspace/layout-file';
