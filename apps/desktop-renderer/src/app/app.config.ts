import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  commandPalettePlugin,
  CORE_PLUGINS,
  fileExplorerPlugin,
  markdownEditorPlugin,
  METADATA_PARSER,
  switcherPlugin,
  VAULT_BRIDGE,
  workspaceCommandsPlugin,
} from '@mycel/ui';
import { createElectronVaultBridge } from './electron-vault-bridge';
import { createMetadataParser } from './metadata-parser';

/** Zoneless ist Standard seit Angular 21; zone.js wird bewusst nicht geladen (Bauplan 4.1, Regel 1). */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: VAULT_BRIDGE, useFactory: createElectronVaultBridge },
    { provide: METADATA_PARSER, useFactory: createMetadataParser },
    // Eigene Funktionen als interne Plugins (Bauplan 1, Grundsatz 2), in Ladereihenfolge.
    {
      provide: CORE_PLUGINS,
      useValue: [
        fileExplorerPlugin,
        markdownEditorPlugin,
        workspaceCommandsPlugin,
        commandPalettePlugin,
        switcherPlugin,
      ],
    },
  ],
};
