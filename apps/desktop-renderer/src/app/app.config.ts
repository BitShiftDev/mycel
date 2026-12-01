import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  CORE_PLUGINS,
  fileExplorerPlugin,
  markdownEditorPlugin,
  VAULT_BRIDGE,
  workspaceCommandsPlugin,
} from '@mycel/ui';
import { createElectronVaultBridge } from './electron-vault-bridge';

/** Zoneless ist Standard seit Angular 21; zone.js wird bewusst nicht geladen (Bauplan 4.1, Regel 1). */
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: VAULT_BRIDGE, useFactory: createElectronVaultBridge },
    // Eigene Funktionen als interne Plugins (Bauplan 1, Grundsatz 2), in Ladereihenfolge.
    {
      provide: CORE_PLUGINS,
      useValue: [fileExplorerPlugin, markdownEditorPlugin, workspaceCommandsPlugin],
    },
  ],
};
