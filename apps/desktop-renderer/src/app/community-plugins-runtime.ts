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
  LOAD_WAIT_MS,
  Notice,
  setHttpTransport,
  type CommunityPluginsDiagnostics,
  type HttpTransport,
  type ModuleRequire,
  type PluginReleaseSource,
  type SlowLoadEvent,
} from '@mycel/compat-obsidian';
import {
  HTTP_CHANNELS,
  PLUGIN_RELEASE_CHANNELS,
  type PluginReleaseRequest,
  type PluginReleaseResult,
} from '@mycel/core';
import type { CorePluginContext } from '@mycel/ui';
import { StoredPluginTrust } from './plugin-trust';
import { IpcSecretBackend } from './secret-backend';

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

/**
 * Unter `window.mycelDiagnostics`: Zustand der Community-Plugins für den Smoke-Test über die
 * Top-100-Plugins (Bauplan 10, Schritt 2) und für Fehlerberichte (Bauplan 11).
 */
export interface MycelDiagnostics {
  /** `true`, sobald die aktivierten Plugins einmal geladen wurden, ob erfolgreich oder nicht. */
  readonly ready: boolean;
  communityPlugins(): CommunityPluginsDiagnostics;
  /** Deaktiviert ein Plugin wie der Schalter in den Einstellungen. */
  disablePlugin(id: string): Promise<void>;
}

type DiagnosticsGlobals = Window & { app?: App; mycelDiagnostics?: MycelDiagnostics };

/**
 * `requestUrl` über den Main-Prozess, ohne CORS (Bauplan 6.2, Stufe 1). `null`, wenn `electron`
 * fehlt, etwa in Unit-Tests; dann bleibt `fetch` des Fensters.
 */
function ipcHttpTransport(nativeRequire: ModuleRequire): HttpTransport | null {
  try {
    const { ipcRenderer } = nativeRequire('electron') as {
      ipcRenderer?: { invoke(channel: string, ...args: unknown[]): Promise<unknown> };
    };
    if (!ipcRenderer) return null;
    return async (request) =>
      (await ipcRenderer.invoke(HTTP_CHANNELS.request, request)) as Awaited<
        ReturnType<HttpTransport>
      >;
  } catch {
    return null;
  }
}

/**
 * Releases auf GitHub über den Main-Prozess (Bauplan 9.2, Zeile 4): Er lädt nur von GitHub, der
 * Renderer nennt nur `owner/repo`. `undefined` ohne `electron`, etwa in Unit-Tests; dann fehlt
 * das Feld zum Installieren.
 */
function ipcReleaseSource(nativeRequire: ModuleRequire): PluginReleaseSource | undefined {
  try {
    const { ipcRenderer } = nativeRequire('electron') as {
      ipcRenderer?: { invoke(channel: string, ...args: unknown[]): Promise<unknown> };
    };
    if (!ipcRenderer) return undefined;
    return {
      fetch: async (repo, withCode) => {
        const request: PluginReleaseRequest = { repo, withCode };
        return (await ipcRenderer.invoke(
          PLUGIN_RELEASE_CHANNELS.fetch,
          request,
        )) as PluginReleaseResult;
      },
    };
  } catch {
    return undefined;
  }
}

/** Wie lange der Hinweis auf Ladefehler stehen bleibt, in Millisekunden. */
const FAILURE_NOTICE_MS = 10_000;

/**
 * Sagt, dass ein Plugin auf sich warten lässt oder nach der Wartezeit doch noch scheiterte; ein
 * späterer Erfolg braucht keinen Hinweis.
 */
function reportSlowLoad({ name, state }: SlowLoadEvent): void {
  if (state === 'loaded') return;
  new Notice(
    state === 'waiting'
      ? `„${name}“ braucht länger als ${LOAD_WAIT_MS / 1000} Sekunden zum Starten. Die übrigen Plugins laden weiter; deaktivieren lässt es sich unter Einstellungen → Community-Plugins.`
      : `„${name}“ ließ sich nicht laden. Details unter Einstellungen → Community-Plugins.`,
    FAILURE_NOTICE_MS,
  );
}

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
  secrets: IpcSecretBackend,
): Promise<void> {
  // Vor den Plugins: `getSecret` antwortet sofort, auch schon in `onload()`.
  await secrets.load().catch((error: unknown) => {
    console.error('Geheimnisse der Plugins konnten nicht geladen werden:', error);
    new Notice('Die gespeicherten Geheimnisse der Plugins ließen sich nicht lesen.');
  });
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
export function startCommunityPlugins(
  options: CommunityPluginsStart,
): Disposable & { quit(): Promise<void> } {
  const { workbench, vault, metadataCache, workspace, info, disposables } = options;
  const secrets = new IpcSecretBackend(options.nativeRequire, info.root, (message) => {
    new Notice(message, FAILURE_NOTICE_MS);
  });
  const app = new App(workbench, {
    vault,
    metadataCache,
    workspace,
    basePath: info.root,
    ...(info.resourceBase === undefined ? {} : { resourceBase: info.resourceBase }),
    secrets,
  });
  const trust = new StoredPluginTrust(options.storage, info.root);
  const releases = ipcReleaseSource(options.nativeRequire);
  const plugins = new CommunityPlugins({
    app,
    trust,
    nativeRequire: options.nativeRequire,
    sharedModules: SHARED_EDITOR_MODULES,
    onSlowLoad: reportSlowLoad,
    ...(releases ? { releases } : {}),
  });
  disposables.add(
    workbench.settingTabs.add(
      new CommunityPluginsTab(workbench, plugins, () => confirmTrust(workbench, plugins)),
    ),
  );
  // Plugins, Versionen und fehlende Symbole für „Fehler melden“ (Bauplan 9.2, Zeile 5).
  disposables.add(
    workbench.issueReports.add({ id: 'community-plugins', collect: () => plugins.issueReport() }),
  );
  setHttpTransport(ipcHttpTransport(options.nativeRequire));
  let ready = false;
  const diagnostics: MycelDiagnostics = {
    get ready() {
      return ready;
    },
    communityPlugins: () => plugins.diagnostics(),
    disablePlugin: (id) => plugins.setEnabled(id, false),
  };
  // Viele Plugins greifen auf das globale `app` zu statt auf `this.app` (Bauplan 6.2, Stufe 3).
  const globals = workbench.document.defaultView as DiagnosticsGlobals | null;
  if (globals) {
    globals.app = app;
    globals.mycelDiagnostics = diagnostics;
  }
  void loadPlugins(app, workbench, plugins, trust, secrets)
    .catch((error: unknown) =>
      console.error('Community-Plugins konnten nicht gestartet werden:', error),
    )
    .finally(() => {
      ready = true;
    });
  return {
    quit: () => app.workspace.runQuitTasks(),
    dispose: () => {
      plugins.dispose();
      setHttpTransport(null);
      if (globals?.app === app) delete globals.app;
      if (globals?.mycelDiagnostics === diagnostics) delete globals.mycelDiagnostics;
    },
  };
}
