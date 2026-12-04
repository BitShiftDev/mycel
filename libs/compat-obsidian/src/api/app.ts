import {
  Properties,
  type Keymap,
  type MetadataCache as MetadataIndex,
  type Scope,
  type Vault as VaultModel,
  type Workbench,
  type Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { connectMarkdownEditors } from '../editor/editor-integration';
import { FileManager } from '../vault/file-manager';
import { MetadataCache } from '../vault/metadata-cache';
import { Vault } from '../vault/vault';
import { Workspace } from '../workspace/workspace';
import { bindWorkbench, workbenchOf } from './app-context';
import { Commands } from './commands';
import { CustomCss } from './custom-css';
import { MetadataTypeManager } from './metadata-type-manager';
import { InternalPlugins, Plugins } from './plugins';

export { currentWorkbench, workbenchOf } from './app-context';

/** Die Kern-Bibliotheken des geöffneten Vaults, auf die `App` die Plugin-API abbildet. */
export interface AppServices {
  readonly vault: VaultModel;
  readonly metadataCache: MetadataIndex;
  readonly workspace: WorkspaceRuntime;
  /** Absoluter Pfad des Vault-Ordners, für `FileSystemAdapter.getBasePath()`. */
  readonly basePath?: string;
  /** Konfigurationsordner im Vault; Standard `.obsidian` (Bauplan 7). */
  readonly configDir?: string;
}

interface AppParts {
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  readonly fileManager: FileManager;
  readonly workspace: Workspace;
}

const services = new WeakMap<App, AppServices>();
const parts = new WeakMap<App, AppParts>();
const commandsByApp = new WeakMap<App, Commands>();
const customCssByApp = new WeakMap<App, CustomCss>();
const pluginsByApp = new WeakMap<App, Plugins>();
const internalPluginsByApp = new WeakMap<App, InternalPlugins>();
const typeManagers = new WeakMap<App, MetadataTypeManager>();

/** Präfix für `loadLocalStorage`/`saveLocalStorage`, getrennt je Vault. */
const LOCAL_STORAGE_PREFIX = 'mycel:';

/**
 * Das `app`-Objekt, das Plugins im Konstruktor bekommen (Bauplan 6.2, Stufe 1).
 *
 * `vault`, `metadataCache`, `fileManager` und `workspace` sind dünne Hüllen um die Kern-
 * Bibliotheken des geöffneten Vaults. Ohne {@link AppServices} gibt es nur die Erweiterungspunkte
 * der {@link Workbench}; der Zugriff auf die Hüllen wirft dann mit Klartext-Meldung.
 */
export class App {
  /** Letztes Tastatur- oder Mausereignis; Mycel setzt es noch nicht. */
  lastEvent: Event | null = null;

  constructor(workbench: Workbench, appServices?: AppServices) {
    bindWorkbench(this, workbench);
    if (appServices) {
      services.set(this, appServices);
      connectMarkdownEditors(this, workbench);
    }
  }

  get vault(): Vault {
    return partsOf(this).vault;
  }

  get metadataCache(): MetadataCache {
    return partsOf(this).metadataCache;
  }

  get fileManager(): FileManager {
    return partsOf(this).fileManager;
  }

  get workspace(): Workspace {
    return partsOf(this).workspace;
  }

  /** Tastenbereiche; Plugins schieben eigene `Scope`s darauf (Bauplan 6.2, Stufe 2). */
  get keymap(): Keymap {
    return workbenchOf(this).keymap;
  }

  /** Bereich der App: Elternbereich für eigene `Scope`s von Plugins. */
  get scope(): Scope {
    return workbenchOf(this).keymap.rootScope;
  }

  /** Inoffiziell, aber verbreitet: `app.commands.executeCommandById` (Bauplan 6.2, Stufe 3). */
  get commands(): Commands {
    let commands = commandsByApp.get(this);
    if (!commands) {
      commands = new Commands(workbenchOf(this));
      commandsByApp.set(this, commands);
    }
    return commands;
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): Theme und CSS-Snippets, siehe {@link CustomCss}. */
  get customCss(): CustomCss {
    let customCss = customCssByApp.get(this);
    if (!customCss) {
      customCss = new CustomCss(workbenchOf(this).appearance);
      customCssByApp.set(this, customCss);
    }
    return customCss;
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): Community-Plugins, siehe {@link Plugins}. */
  get plugins(): Plugins {
    let plugins = pluginsByApp.get(this);
    if (!plugins) {
      plugins = new Plugins(this);
      pluginsByApp.set(this, plugins);
    }
    return plugins;
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): eingebaute Funktionen, siehe {@link InternalPlugins}. */
  get internalPlugins(): InternalPlugins {
    let internalPlugins = internalPluginsByApp.get(this);
    if (!internalPlugins) {
      const workbench = workbenchOf(this);
      internalPlugins = new InternalPlugins((id) => workbench.config.pluginOptions(id), {
        bookmarks: () => workbench.bookmarks,
      });
      internalPluginsByApp.set(this, internalPlugins);
    }
    return internalPlugins;
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): Typen der Eigenschaften, siehe {@link MetadataTypeManager}. */
  get metadataTypeManager(): MetadataTypeManager {
    let manager = typeManagers.get(this);
    if (!manager) {
      // Ohne Editor (etwa in Tests) eigene Eigenschaften über denselben Index und dieselbe Datei.
      const workbench = workbenchOf(this);
      const index = services.get(this)?.metadataCache;
      const properties =
        workbench.properties ??
        (index
          ? new Properties({ config: workbench.appearance.config, metadataCache: index })
          : null);
      if (!properties) {
        throw new Error('Diese Funktion braucht einen geöffneten Vault; die App hat noch keinen.');
      }
      manager = new MetadataTypeManager(properties);
      typeManagers.set(this, manager);
    }
    return manager;
  }

  /** Inoffiziell: `obsidian` für das dunkle, `moonstone` für das helle Farbschema (Bauplan 7). */
  getTheme(): 'obsidian' | 'moonstone' {
    return this.isDarkMode() ? 'obsidian' : 'moonstone';
  }

  /** Dunkles Theme aktiv? Themes schalten über die Klasse `theme-dark` am `body` (Bauplan 7). */
  isDarkMode(): boolean {
    return workbenchOf(this).document.body.classList.contains('theme-dark');
  }

  /** Wert aus `localStorage` für diesen Vault; `null`, wenn er fehlt oder kaputt ist. */
  loadLocalStorage(key: string): unknown {
    const raw = localStorageOf(this)?.getItem(localStorageKey(this, key));
    if (raw === null || raw === undefined) return null;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }

  /** Speichert einen Wert für diesen Vault in `localStorage`; `null` entfernt ihn. */
  saveLocalStorage(key: string, data: unknown): void {
    const storage = localStorageOf(this);
    if (!storage) return;
    const fullKey = localStorageKey(this, key);
    if (data === null || data === undefined) storage.removeItem(fullKey);
    else storage.setItem(fullKey, JSON.stringify(data));
  }
}

/**
 * Legt die Hüllen beim ersten Zugriff an. Außerhalb der Klasse, damit Plugins sie nicht sehen;
 * dieselbe App liefert immer dieselben Objekte.
 */
function partsOf(app: App): AppParts {
  let result = parts.get(app);
  if (result) return result;
  const source = services.get(app);
  if (!source) {
    throw new Error('Diese Funktion braucht einen geöffneten Vault; die App hat noch keinen.');
  }
  const workbench = workbenchOf(app);
  const vault = new Vault(source.vault, {
    ...(source.basePath === undefined ? {} : { basePath: source.basePath }),
    ...(source.configDir === undefined ? {} : { configDir: source.configDir }),
    config: workbench.appearance.config,
  });
  const metadataCache = new MetadataCache(source.metadataCache, vault);
  const workspace = new Workspace({
    app,
    runtime: source.workspace,
    views: workbench.views,
    editorExtensions: workbench.editorExtensions,
    vault,
    vaultModel: source.vault,
    metadataIndex: source.metadataCache,
    document: workbench.document,
  });
  result = { vault, metadataCache, fileManager: new FileManager(vault, metadataCache), workspace };
  parts.set(app, result);
  return result;
}

function localStorageOf(app: App): Storage | null {
  try {
    return workbenchOf(app).document.defaultView?.localStorage ?? null;
  } catch {
    // Ohne Zugriff auf `localStorage`, etwa in einem gesperrten Kontext.
    return null;
  }
}

function localStorageKey(app: App, key: string): string {
  const name = services.get(app)?.vault.name ?? '';
  return `${LOCAL_STORAGE_PREFIX}${name}:${key}`;
}

/** Ob die App einen geöffneten Vault hat; ohne ihn werfen `vault`, `workspace` usw. */
export function hasVault(app: App): boolean {
  return services.has(app);
}
