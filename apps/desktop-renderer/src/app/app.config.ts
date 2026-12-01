import {
  ApplicationConfig,
  DOCUMENT,
  inject,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import type { ModuleRequire } from '@mycel/compat-obsidian';
import {
  commandPalettePlugin,
  CORE_PLUGINS,
  fileExplorerPlugin,
  markdownEditorPlugin,
  METADATA_PARSER,
  settingsPlugin,
  switcherPlugin,
  VAULT_BRIDGE,
  workspaceCommandsPlugin,
} from '@mycel/ui';
import { createCommunityPluginsPlugin } from './community-plugins-plugin';
import { createElectronVaultBridge } from './electron-vault-bridge';
import { createMetadataParser } from './metadata-parser';

/**
 * Electrons natives `require`, am Angular-Bundler vorbei (Bauplan 4.1, Regel 6); im Browser und in
 * Unit-Tests gibt es keins.
 */
function nativeRequire(): ModuleRequire | null {
  const candidate = (globalThis as { require?: unknown }).require;
  return typeof candidate === 'function' ? (candidate as ModuleRequire) : null;
}

/** Zoneless ist Standard seit Angular 21; zone.js wird bewusst nicht geladen (Bauplan 4.1, Regel 1). */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: VAULT_BRIDGE, useFactory: createElectronVaultBridge },
    { provide: METADATA_PARSER, useFactory: createMetadataParser },
    // Eigene Funktionen als interne Plugins (Bauplan 1, Grundsatz 2), in Ladereihenfolge.
    // Community-Plugins kommen zuletzt, damit sie die Befehle und Views der App vorfinden.
    {
      provide: CORE_PLUGINS,
      useFactory: () => [
        fileExplorerPlugin,
        markdownEditorPlugin,
        workspaceCommandsPlugin,
        commandPalettePlugin,
        switcherPlugin,
        settingsPlugin,
        createCommunityPluginsPlugin({
          nativeRequire: nativeRequire(),
          storage: inject(DOCUMENT).defaultView?.localStorage ?? null,
        }),
      ],
    },
  ],
};
