import {
  SHARED_EDITOR_MODULES,
  type Disposable,
  type Workbench,
  type Workspace,
} from '@mycel/api-v2';
import {
  App,
  CommunityPlugins,
  CommunityPluginsTab,
  confirmCommunityPlugins,
  Notice,
  type ModuleRequire,
} from '@mycel/compat-obsidian';
import type { CorePluginContext } from '@mycel/ui';
import { StoredPluginTrust } from './plugin-trust';

/**
 * Laufzeit der Community-Plugins, als eigener Chunk nachgeladen: Die Kompatibilitätsschicht wird
 * erst gebraucht, wenn ein Vault offen ist, und soll den Start der App nicht verlangsamen
 * (Bauplan 10, Schritt 5).
 */
export interface CommunityPluginsStart extends CorePluginContext {
  readonly workspace: Workspace;
  readonly nativeRequire: ModuleRequire;
  readonly storage: Storage | null;
}

/** Wie lange der Hinweis auf Ladefehler stehen bleibt, in Millisekunden. */
const FAILURE_NOTICE_MS = 10_000;

/** Fragt mit den aktivierten Plugins und den Hinweisen der statischen Analyse (Bauplan 6.4). */
async function confirmTrust(workbench: Workbench, plugins: CommunityPlugins): Promise<boolean> {
  const byId = new Map(plugins.plugins().map((plugin) => [plugin.id, plugin]));
  const enabled = plugins.enabledIds().flatMap((id) => byId.get(id) ?? []);
  const entries = await Promise.all(
    enabled.map(async (plugin) => ({
      name: plugin.manifest?.name ?? plugin.id,
      capabilities: await plugins.capabilities(plugin.id),
    })),
  );
  return confirmCommunityPlugins(workbench, entries);
}

/**
 * Lädt die aktivierten Plugins. Im eingeschränkten Modus fragt Mycel einmal je Vault, ob sie
 * laufen dürfen; danach nur noch über die Einstellungen.
 */
async function loadPlugins(
  app: App,
  workbench: Workbench,
  plugins: CommunityPlugins,
  trust: StoredPluginTrust,
): Promise<void> {
  await plugins.start();
  // Plugins, die beim Start geladen wurden, erfahren danach vom fertigen Layout
  // (`onLayoutReady`); später geladene bekommen den Rückruf sofort.
  app.workspace.markLayoutReady();

  const installed = new Set(plugins.plugins().map((plugin) => plugin.id));
  const waiting = plugins.enabledIds().some((id) => installed.has(id));
  if (plugins.restricted && waiting && !trust.isDecided()) {
    if (await confirmTrust(workbench, plugins)) {
      await plugins.setRestricted(false);
    } else {
      trust.setTrusted(false);
    }
  }

  const failures = plugins.failures();
  if (failures.length > 0) {
    new Notice(
      `${failures.length === 1 ? 'Ein Community-Plugin konnte' : `${failures.length} Community-Plugins konnten`} nicht geladen werden. Details unter Einstellungen → Community-Plugins.`,
      FAILURE_NOTICE_MS,
    );
  }
  const missing = plugins.missingSymbols();
  if (missing.length > 0) {
    // Grundlage für Fehlerberichte mit fehlenden Symbolen (Bauplan 11).
    console.warn('Plugins nutzen Teile der API, die Mycel noch fehlen:', missing.join(', '));
  }
}

/**
 * Verbindet Vault, Index und Workspace mit der Kompatibilitätsschicht, trägt den Tab
 * „Community-Plugins“ ein und lädt die Plugins im Hintergrund (Bauplan 6.1). `dispose()` entlädt
 * alle Plugins.
 */
export function startCommunityPlugins(options: CommunityPluginsStart): Disposable {
  const { workbench, vault, metadataCache, workspace, info, disposables } = options;
  const app = new App(workbench, { vault, metadataCache, workspace, basePath: info.root });
  const trust = new StoredPluginTrust(options.storage, info.root);
  const plugins = new CommunityPlugins({
    app,
    trust,
    nativeRequire: options.nativeRequire,
    sharedModules: SHARED_EDITOR_MODULES,
  });
  disposables.add(
    workbench.settingTabs.add(
      new CommunityPluginsTab(workbench, plugins, () => confirmTrust(workbench, plugins)),
    ),
  );
  void loadPlugins(app, workbench, plugins, trust).catch((error: unknown) =>
    console.error('Community-Plugins konnten nicht gestartet werden:', error),
  );
  return { dispose: () => plugins.dispose() };
}
