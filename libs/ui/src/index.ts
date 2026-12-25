/**
 * @mycel/ui: Angular-Komponenten und Services der eigenen Oberfläche.
 *
 * Einzige Bibliothek mit Angular. Komponenten, deren DOM Themes treffen sollen, nutzen
 * `ViewEncapsulation.None` und die Strukturklassen; Angular rendert nie in DOM, das ein Plugin
 * bekommt (Bauplan 4.1, Regeln 3 und 5).
 */
export {
  appearancePlugin,
  TOGGLE_THEME_COMMAND,
  USE_DARK_COMMAND,
  USE_LIGHT_COMMAND,
} from './appearance/appearance-plugin';
export { profilePlugin } from './profile/profile-plugin';
export { ActiveDesign } from './appearance/active-design';
export { BACKLINK_VIEW_TYPE, backlinkPlugin } from './backlinks/backlink-plugin';
export { BOOKMARKS_VIEW_TYPE, bookmarksPlugin } from './bookmarks/bookmarks-plugin';
export { basesPlugin, NEW_BASE_COMMAND } from './bases/bases-plugin';
export { calendarPlugin, OPEN_CALENDAR_COMMAND } from './calendar/calendar-plugin';
export { canvasPlugin, NEW_CANVAS_COMMAND } from './canvas/canvas-plugin';
export {
  COMMAND_PALETTE_COMMAND,
  commandPalettePlugin,
} from './command-palette/command-palette-plugin';
export { CONTEXT_VIEW_TYPE, contextPlugin } from './context/context-plugin';
export { folderPagePlugin, OPEN_FOLDER_PAGE_COMMAND } from './folder-page/folder-page-plugin';
export { mapPlugin } from './map/map-plugin';
export { OPEN_MAP_COMMAND } from './map/map-ids';
export { inboxPlugin, OPEN_INBOX_COMMAND } from './inbox/inbox-plugin';
export { OPEN_TODAY_PAGE_COMMAND, todayPlugin } from './today/today-plugin';
export { trailPlugin } from './trail/trail-plugin';
export {
  DAILY_NOTES_ID,
  dailyNotesPlugin,
  NEXT_DAILY_NOTE_COMMAND,
  OPEN_TODAY_COMMAND,
  PREVIOUS_DAILY_NOTE_COMMAND,
} from './daily-notes/daily-notes-plugin';
export { COLOR_ROLES_VIEW_TYPE, SHOW_COLOR_ROLES_COMMAND } from './color-roles/color-roles-ids';
export { colorRolesPlugin } from './color-roles/color-roles-plugin';
export {
  createFileRecoveryPlugin,
  FILE_RECOVERY_ID,
  FILE_RECOVERY_VIEW_TYPE,
  fileRecoveryPlugin,
  OPEN_FILE_RECOVERY_COMMAND,
} from './file-recovery/file-recovery-plugin';
export { FOOTNOTES_VIEW_TYPE, footnotesPlugin } from './footnotes/footnotes-plugin';
export { fileExplorerPlugin, FILE_EXPLORER_VIEW_TYPE } from './file-explorer/file-explorer-plugin';
export {
  GRAPH_VIEW_TYPE,
  graphPlugin,
  LOCAL_GRAPH_VIEW_TYPE,
  localGraphPlugin,
  OPEN_GRAPH_COMMAND,
  OPEN_LOCAL_GRAPH_COMMAND,
} from './graph/graph-plugin';
export { GRAPH_LAYOUT_FACTORY } from './graph/graph-layout-factory';
export { GRAPH_RENDERER_FACTORY, type GraphRenderer } from './graph/graph-renderer';
export { markdownEditorPlugin } from './markdown-editor/markdown-editor-plugin';
export {
  EXTRACT_HEADING_COMMAND,
  EXTRACT_SELECTION_COMMAND,
  MERGE_NOTE_COMMAND,
  NOTE_COMPOSER_ID,
  noteComposerPlugin,
} from './note-composer/note-composer-plugin';
export { OUTLINE_VIEW_TYPE, outlinePlugin } from './outline/outline-plugin';
export { OUTGOING_LINK_VIEW_TYPE, outgoingLinkPlugin } from './outgoing-links/outgoing-link-plugin';
export { pagePreviewPlugin } from './page-preview/page-preview-plugin';
export { pdfPlugin } from './pdf/pdf-plugin';
export {
  ALL_PROPERTIES_VIEW_TYPE,
  allPropertiesPlugin,
  filePropertiesPlugin,
} from './properties/properties-plugin';
export { CORE_PLUGINS, type CorePlugin, type CorePluginContext } from './session/core-plugin';
export { METADATA_PARSER } from './session/metadata-parser';
export { SEARCH_BACKEND } from './session/search-backend';
export { GlobalSearch } from './search/global-search';
export { SEARCH_FIELD_COMMAND, searchFieldPlugin } from './search-field/search-field-plugin';
export { SEARCH_COMMAND, SEARCH_VIEW_TYPE, searchPlugin } from './search/search-plugin';
export { VAULT_BRIDGE, type VaultBridge } from './session/vault-bridge';
export { LAYOUT_FILE, VaultSession, type ShellElements } from './session/vault-session';
export { Icon } from './icons/icon';
export { MascotImage } from './mascot/mascot-image';
export { navigationPlugin } from './navigation/navigation-plugin';
export { newTabPlugin } from './new-tab/new-tab-plugin';
export { ReducedMotion } from './mascot/reduced-motion';
export { AngularView } from './workspace/angular-view';
export { PopoutWindows } from './workspace/popout-windows';
export { Sidedock } from './workspace/sidedock';
export { OPEN_SETTINGS_COMMAND, settingsPlugin } from './settings/settings-plugin';
export type { AboutTabOptions, AboutTabUpdates } from './about/about-tab';
export { AppUpdates, describeUpdateState } from './app-update/app-updates';
export {
  ABOUT_TAB_ID,
  issueReportPlugin,
  REPORT_ISSUE_COMMAND,
} from './issue-report/issue-report-plugin';
export {
  SPELLCHECK_BRIDGE,
  type SpellcheckBridge,
  type SpellcheckControl,
} from './spellcheck/spellcheck-bridge';
export { spellcheckPlugin } from './spellcheck/spellcheck-plugin';
export { hotkeysPlugin, HOTKEYS_TAB_ID, OPEN_HOTKEYS_COMMAND } from './hotkeys/hotkeys-plugin';
export {
  collectIssueReportSections,
  ERROR_LOG,
  IssueReporting,
} from './issue-report/issue-reporting';
export { editorToolsPlugin } from './editor-tools/editor-tools-plugin';
export {
  findSlashTrigger,
  SlashCommandSuggest,
  slashCommandsPlugin,
} from './slash-commands/slash-commands-plugin';
export { conflictsPlugin, SHOW_CONFLICTS_COMMAND } from './sync/conflicts-plugin';
export { SYNC_COMMAND, SYNC_SETUP_COMMAND, syncPlugin } from './sync/sync-plugin';
export { SWITCHER_COMMAND, switcherPlugin } from './switcher/switcher-plugin';
export { SplitPane } from './workspace/split-pane';
export { TAG_VIEW_TYPE, tagPanePlugin } from './tags/tag-pane-plugin';
export { workspaceCommandsPlugin } from './workspace/workspace-commands-plugin';
export {
  INSERT_DATE_COMMAND,
  INSERT_TEMPLATE_COMMAND,
  INSERT_TIME_COMMAND,
  NEW_FROM_TEMPLATE_COMMAND,
  TEMPLATES_ID,
  templatesPlugin,
} from './templates/templates-plugin';
export { SWITCH_VAULT_COMMAND } from './vault-switcher/vault-switcher';
export { vaultSwitcherPlugin } from './vault-switcher/vault-switcher-plugin';
export { wordCountPlugin } from './word-count/word-count-plugin';
export {
  LOAD_WORKSPACE_COMMAND,
  MANAGE_WORKSPACES_COMMAND,
  SAVE_WORKSPACE_COMMAND,
  WORKSPACES_ID,
  workspacesPlugin,
} from './workspaces/workspaces-plugin';
export { WindowChrome } from './window/window-chrome';
export { onDemandPlugin } from './on-demand/on-demand-plugin';
