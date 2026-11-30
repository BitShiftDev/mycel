/**
 * @mycel/ui: Angular-Komponenten und Services der eigenen Oberfläche.
 *
 * Einzige Bibliothek mit Angular. Komponenten, deren DOM Themes treffen sollen, nutzen
 * `ViewEncapsulation.None` und die Strukturklassen; Angular rendert nie in DOM, das ein Plugin
 * bekommt (Bauplan 4.1, Regeln 3 und 5).
 */
export { fileExplorerPlugin, FILE_EXPLORER_VIEW_TYPE } from './file-explorer/file-explorer-plugin';
export { MARKDOWN_VIEW_TYPE, notePreviewPlugin } from './note-preview/note-preview-plugin';
export { CORE_PLUGINS, type CorePlugin, type CorePluginContext } from './session/core-plugin';
export { VAULT_BRIDGE, type VaultBridge } from './session/vault-bridge';
export { LAYOUT_FILE, VaultSession, type ShellElements } from './session/vault-session';
export { AngularView } from './workspace/angular-view';
export { Sidedock } from './workspace/sidedock';
export { SplitPane } from './workspace/split-pane';
