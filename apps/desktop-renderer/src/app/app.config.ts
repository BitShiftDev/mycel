import {
  ApplicationConfig,
  DOCUMENT,
  inject,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import type { ModuleRequire } from '@mycel/compat-obsidian';
import { t } from '@mycel/i18n';
import { hostIpc, mobileHost } from '@mycel/core';
import {
  allPropertiesPlugin,
  appearancePlugin,
  colorRolesPlugin,
  backlinkPlugin,
  basesPlugin,
  bookmarksPlugin,
  calendarPlugin,
  canvasPlugin,
  commandPalettePlugin,
  conflictsPlugin,
  contextPlugin,
  CORE_PLUGINS,
  dailyNotesPlugin,
  ERROR_LOG,
  fileExplorerPlugin,
  filePropertiesPlugin,
  fileRecoveryPlugin,
  folderPagePlugin,
  footnotesPlugin,
  GRAPH_LAYOUT_FACTORY,
  graphPlugin,
  hotkeysPlugin,
  inboxPlugin,
  issueReportPlugin,
  localGraphPlugin,
  mapPlugin,
  markdownEditorPlugin,
  navigationPlugin,
  newTabPlugin,
  METADATA_PARSER,
  noteComposerPlugin,
  onDemandPlugin,
  outgoingLinkPlugin,
  outlinePlugin,
  pagePreviewPlugin,
  pdfPlugin,
  profilePlugin,
  SEARCH_BACKEND,
  SPELLCHECK_BRIDGE,
  searchFieldPlugin,
  searchPlugin,
  settingsPlugin,
  slashCommandsPlugin,
  spellcheckPlugin,
  switcherPlugin,
  syncPlugin,
  tagPanePlugin,
  templatesPlugin,
  todayPlugin,
  trailPlugin,
  VAULT_BRIDGE,
  vaultSwitcherPlugin,
  wordCountPlugin,
  workspaceCommandsPlugin,
  workspacesPlugin,
  editorToolsPlugin,
} from '@mycel/ui';
import { createCommunityPluginsPlugin } from './community-plugins-plugin';
import { createElectronSpellcheckBridge } from './electron-spellcheck-bridge';
import { createElectronVaultBridge } from './electron-vault-bridge';
import { createGraphLayout } from './graph-worker';
import { createMetadataParser, createSearchBackend } from './index-worker';
import { sessionErrors } from './session-errors';

const withoutNode: ModuleRequire = (id) => {
  throw new Error(t('pluginLoading.notOnPhone', { module: id }));
};

/**
 * Electrons natives `require`, am Angular-Bundler vorbei (Bauplan 4.1, Regel 6); im Browser und in
 * Unit-Tests gibt es keins.
 */
function nativeRequire(): ModuleRequire | null {
  // Das Handy hat weder Node noch Electron; `createPluginRequire` erklärt es dem Plugin.
  if (mobileHost()) return withoutNode;
  const candidate = (globalThis as { require?: unknown }).require;
  return typeof candidate === 'function' ? (candidate as ModuleRequire) : null;
}

/** Zoneless ist Standard seit Angular 21; zone.js wird bewusst nicht geladen (Bauplan 4.1, Regel 1). */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: VAULT_BRIDGE, useFactory: createElectronVaultBridge },
    { provide: SPELLCHECK_BRIDGE, useFactory: createElectronSpellcheckBridge },
    { provide: ERROR_LOG, useValue: sessionErrors },
    { provide: METADATA_PARSER, useFactory: createMetadataParser },
    { provide: SEARCH_BACKEND, useFactory: createSearchBackend },
    { provide: GRAPH_LAYOUT_FACTORY, useValue: createGraphLayout },
    // Eigene Funktionen als interne Plugins (Bauplan 1, Grundsatz 2), in Ladereihenfolge.
    // Community-Plugins kommen zuletzt, damit sie die Befehle und Views der App vorfinden.
    {
      provide: CORE_PLUGINS,
      useFactory: () => [
        // Linke Seitenleiste: Dateibaum, dahinter Suche, Lesezeichen und alle Eigenschaften.
        fileExplorerPlugin,
        folderPagePlugin,
        inboxPlugin,
        searchPlugin,
        bookmarksPlugin,
        markdownEditorPlugin,
        // Rechtsklick im Editor: Rechtschreibvorschläge und Zwischenablage.
        spellcheckPlugin,
        allPropertiesPlugin,
        pagePreviewPlugin,
        // Rechte Seitenleiste in dieser Reihenfolge; der erste Tab bleibt sichtbar.
        // Tag-Übersicht und Eigenschaften brauchen Renderer und Eigenschaften aus
        // markdownEditorPlugin.
        // „Umfeld“ zuerst: In der neuen Oberfläche ist es der sichtbare Tab.
        contextPlugin,
        backlinkPlugin,
        outgoingLinkPlugin,
        outlinePlugin,
        footnotesPlugin,
        localGraphPlugin,
        tagPanePlugin,
        filePropertiesPlugin,
        // Graph als Tab im Hauptbereich, mit Knopf in der Ribbon-Leiste.
        graphPlugin,
        // Neue Oberfläche: die Karte rund um die aktuelle Notiz; übernimmt Strg+G vom Graph.
        mapPlugin,
        // Canvas für `.canvas`-Dateien; nach markdownEditorPlugin, dessen Renderer es nutzt.
        canvasPlugin,
        pdfPlugin,
        // Bases für `.base`-Dateien; ebenfalls nach markdownEditorPlugin.
        basesPlugin,
        // Karteikarten, Drucken und Diagramme; nach markdownEditorPlugin wegen des Renderers.
        onDemandPlugin,
        workspaceCommandsPlugin,
        // Neue Oberfläche: Links öffnen Spalten nebeneinander.
        trailPlugin,
        commandPalettePlugin,
        switcherPlugin,
        // Neue Oberfläche: ein Suchfeld für alles, auch hinter Strg+O und Strg+P.
        searchFieldPlugin,
        // Leere Tabs nennen Quick Switcher und Befehlspalette, also nach beiden.
        newTabPlugin,
        // Vor den Community-Plugins: Bei gleichem Auslöser gewinnt die zuerst angemeldete Liste.
        slashCommandsPlugin,
        settingsPlugin,
        navigationPlugin,
        vaultSwitcherPlugin,
        appearancePlugin,
        // Tabs „Profil“ und „Tastenkürzel“ hinter „Darstellung“.
        profilePlugin,
        hotkeysPlugin,
        colorRolesPlugin,
        // Nach dem Layout: Die heutige Notiz öffnet beim Start im wiederhergestellten Workspace.
        dailyNotesPlugin,
        // Danach: „Heute“ tritt nur an die Stelle eines leeren Tabs, nicht der heutigen Notiz.
        todayPlugin,
        calendarPlugin,
        templatesPlugin,
        noteComposerPlugin,
        // Nach dem Layout: sichert die Dateien der wiederhergestellten Tabs.
        fileRecoveryPlugin,
        // Vor den Community-Plugins, damit die eigenen Einträge in der Statusleiste vorn stehen.
        wordCountPlugin,
        workspacesPlugin,
        // Abgleich mit anderen Geräten, nur in Vaults mit Git-Repository.
        syncPlugin,
        // Zwei Fassungen einer Datei nebeneinander; auch ohne Sync.
        conflictsPlugin,
        // „Über Mycel“ als letzter eigener Tab vor den Community-Plugins.
        issueReportPlugin,
        // Formatbefehle, Suche in der Notiz, Vorschläge für Links und Tags, eingefügte Bilder. Lädt
        // nach dem Start nach; erst hier, damit „Heute“ nicht darauf wartet.
        editorToolsPlugin,
        createCommunityPluginsPlugin({
          nativeRequire: nativeRequire(),
          ipc: hostIpc(),
          storage: inject(DOCUMENT).defaultView?.localStorage ?? null,
        }),
      ],
    },
  ],
};
