import type { Disposable } from '@mycel/api-v2';
import type { ModuleRequire } from '@mycel/compat-obsidian';
import type { HostIpc } from '@mycel/core';
import type { CorePlugin, CorePluginContext } from '@mycel/ui';

/** Was das interne Plugin aus der Umgebung braucht; in Unit-Tests ohne Electron beides `null`. */
export interface CommunityPluginsHost {
  /** Electrons natives `require`; ohne es laufen keine Plugins. */
  readonly nativeRequire: ModuleRequire | null;
  readonly ipc: HostIpc | null;
  /** Ablage für das Vertrauen je Vault, im Profil der App. */
  readonly storage: Storage | null;
}

/**
 * Lädt die Community-Plugins des geöffneten Vaults über die Kompatibilitätsschicht (Bauplan 6.1)
 * und trägt den Tab „Community-Plugins“ in die Einstellungen ein.
 *
 * Läuft nach dem Wiederherstellen des Layouts und im Hintergrund: Der Vault ist sofort nutzbar,
 * Tabs mit Views von Plugins baut der Workspace neu auf, sobald das Plugin seinen View-Typ
 * anmeldet. Beim Schließen des Vaults werden alle Plugins entladen, solange der Workspace noch
 * besteht.
 */
export function createCommunityPluginsPlugin(host: CommunityPluginsHost): CorePlugin {
  let context: CorePluginContext | null = null;
  let running: (Disposable & { quit(): Promise<void> }) | null = null;
  // Zählt geöffnete Vaults, damit ein spät geladener Chunk nicht in einen geschlossenen startet.
  let generation = 0;

  return {
    id: 'community-plugins',
    load(loadContext) {
      context = loadContext;
    },
    onLayoutReady(workspace) {
      const { nativeRequire, ipc, storage } = host;
      const current = context;
      if (!current || !nativeRequire) return;
      const started = ++generation;
      void import('./community-plugins-runtime')
        .then(({ startCommunityPlugins }) => {
          if (started !== generation) return;
          running = startCommunityPlugins({ ...current, workspace, nativeRequire, ipc, storage });
        })
        .catch((error: unknown) =>
          console.error('Community-Plugins konnten nicht gestartet werden:', error),
        );
    },
    async onQuit() {
      await running?.quit();
    },
    onClose() {
      generation++;
      running?.dispose();
      running = null;
      context = null;
    },
  };
}
