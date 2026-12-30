import { t } from '@mycel/i18n';
import {
  FileOperations,
  Properties,
  openSearch,
  revealInFileExplorer,
  type Keymap,
  type MetadataCache as MetadataIndex,
  type Scope,
  type Vault as VaultModel,
  type Workbench,
  type Workspace as WorkspaceRuntime,
} from '@mycel/api-v2';
import { connectMarkdownEditors } from '../editor/editor-integration';
import { createEmbeddedCanvas } from '../workspace/embedded-canvas';
import { createGraphViews } from '../workspace/graph-internals';
import type { TAbstractFile } from '../vault/files';
import { FileManager } from '../vault/file-manager';
import { MetadataCache } from '../vault/metadata-cache';
import { Vault } from '../vault/vault';
import { Workspace } from '../workspace/workspace';
import { AppMap, bindWorkbench, workbenchOf } from './app-context';
import { AppSetting } from './app-setting';
import { DragManager } from '../ui/drag-manager';
import { EmbedRegistryShim } from './embed-registry';
import { fileUrl } from './file-url';
import { FoldManager } from './fold-manager';
import { HotkeyManager } from './hotkey-manager';
import { ViewRegistryShim } from './view-registry';
import { createMemorySecretBackend, SecretStorage, type SecretBackend } from './secret-storage';
import { Commands } from './commands';
import { toCommandDefinition } from './command-definition';
import { CustomCss } from './custom-css';
import { Platform } from './platform';
import { MetadataTypeManager } from './metadata-type-manager';
import { Events } from './events';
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
  /** Anfang der Ressourcen-URLs des Vaults (`VaultInfo.resourceBase`), für `getResourcePath`. */
  readonly resourceBase?: string;
  /** Speicher für `app.secretStorage`; Standard: nur im Arbeitsspeicher. */
  readonly secrets?: SecretBackend;
}

interface AppParts {
  readonly vault: Vault;
  readonly metadataCache: MetadataCache;
  readonly fileManager: FileManager;
  readonly workspace: Workspace;
}

const services = new AppMap<AppServices>();
const parts = new AppMap<AppParts>();
const commandsByApp = new AppMap<Commands>();
const customCssByApp = new AppMap<CustomCss>();
const pluginsByApp = new AppMap<Plugins>();
const internalPluginsByApp = new AppMap<InternalPlugins>();
const typeManagers = new AppMap<MetadataTypeManager>();
const secretStorages = new AppMap<SecretStorage>();
const hotkeyManagers = new AppMap<HotkeyManager>();
const viewRegistries = new AppMap<ViewRegistryShim>();
const embedRegistries = new AppMap<EmbedRegistryShim>();
const settingsByApp = new AppMap<AppSetting>();
const dragManagers = new AppMap<DragManager>();
const foldManagers = new AppMap<FoldManager>();

/** Präfix für `loadLocalStorage`/`saveLocalStorage`, getrennt je Vault. */
const LOCAL_STORAGE_PREFIX = 'mycel:';

/**
 * Das `app`-Objekt, das Plugins im Konstruktor bekommen (Bauplan 6.2, Stufe 1).
 *
 * `vault`, `metadataCache`, `fileManager` und `workspace` sind dünne Hüllen um die Kern-
 * Bibliotheken des geöffneten Vaults. Ohne {@link AppServices} gibt es nur die Erweiterungspunkte
 * der {@link Workbench}; der Zugriff auf die Hüllen wirft dann mit Klartext-Meldung.
 */
export class App extends Events {
  /** Letztes Tastatur- oder Mausereignis; Mycel setzt es noch nicht. */
  lastEvent: Event | null = null;
  /** Inoffiziell: wie `Platform.isMobile`. */
  readonly isMobile = Platform.isMobile;

  constructor(workbench: Workbench, appServices?: AppServices) {
    // Ereignisse der App selbst (`window-open`, `css-change` …): Plugins melden sich an, auch
    // wenn Mycel nicht jedes davon auslöst (Scroll Speed, Tag Buddy).
    super();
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
      commands = withApp(
        new Commands(workbenchOf(this), (command) => toCommandDefinition(command, this)),
        this,
      );
      commandsByApp.set(this, commands);
    }
    return commands;
  }

  /** API-Schlüssel und Passwörter von Plugins, siehe {@link SecretStorage}. */
  get secretStorage(): SecretStorage {
    return once(
      secretStorages,
      this,
      () => new SecretStorage(services.get(this)?.secrets ?? createMemorySecretBackend()),
    );
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): Kennung des Vaults. Plugins benennen damit ihre
   * IndexedDB-Datenbanken (Notebook Navigator), deshalb je Vault-Ordner dieselbe.
   */
  get appId(): string {
    const source = services.get(this);
    return vaultId(source?.basePath ?? source?.vault.name ?? '');
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): Kürzel der Befehle, siehe {@link HotkeyManager}. */
  get hotkeyManager(): HotkeyManager {
    return once(hotkeyManagers, this, () => new HotkeyManager(workbenchOf(this)));
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): View-Typen, siehe {@link ViewRegistryShim}. */
  get viewRegistry(): ViewRegistryShim {
    return once(viewRegistries, this, () => new ViewRegistryShim(workbenchOf(this)));
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): Einbettungen, siehe {@link EmbedRegistryShim}. */
  get embedRegistry(): EmbedRegistryShim {
    return once(embedRegistries, this, () => new EmbedRegistryShim());
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): der Einstellungsdialog, siehe {@link AppSetting}. */
  get setting(): AppSetting {
    return once(settingsByApp, this, () => withApp(new AppSetting(workbenchOf(this)), this));
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): Ziehen und Ablegen, siehe {@link DragManager}. */
  get dragManager(): DragManager {
    return once(dragManagers, this, () => new DragManager(this, workbenchOf(this).document));
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): zugeklappte Abschnitte, siehe {@link FoldManager}. */
  get foldManager(): FoldManager {
    return once(foldManagers, this, () => new FoldManager(workbenchOf(this)));
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): öffnet eine Datei des Vaults im Standardprogramm (Image
   * Converter, Iconic, PDF++, Git, Templater). Wie im Dateibaum lehnt der Main-Prozess Programme
   * und Skripte ab; ein Ordner öffnet sich im Dateimanager. Fehler kommen als abgelehntes
   * Ergebnis, die Plugins melden sie selbst.
   */
  async openWithDefaultApp(path: string): Promise<void> {
    const target = vaultPath(path);
    const shell = systemShellOf(this);
    const isFolder = services.get(this)?.vault.getFolder(target) != null;
    await (isFolder ? shell.showInFolder(target) : shell.openWithDefaultApp(target));
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): zeigt Datei oder Ordner im Dateimanager des Systems. */
  async showInFolder(path: string): Promise<void> {
    await systemShellOf(this).showInFolder(vaultPath(path));
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): eine Adresse, die Vault und Datei nennt, trotz des Namens
   * mit dem Schema `mycel:`. In Mycel öffnet ein Klick darauf die Datei, siehe `openFileUrls`.
   */
  getObsidianUrl(file: TAbstractFile): string {
    return fileUrl(services.get(this)?.vault.name ?? '', file.path);
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): die großen Bereiche des Fensters, in die Plugins Klassen
   * setzen oder einhängen (tldraw, Theme Design Utilities).
   */
  get dom(): {
    readonly appContainerEl: HTMLElement;
    readonly workspaceEl: HTMLElement;
    readonly statusBarEl: HTMLElement;
  } {
    const workbench = workbenchOf(this);
    const { body } = workbench.document;
    const appContainerEl = body.querySelector<HTMLElement>('.app-container') ?? body;
    return {
      appContainerEl,
      workspaceEl: appContainerEl.querySelector<HTMLElement>('.workspace') ?? appContainerEl,
      statusBarEl: workbench.statusBarContainerEl,
    };
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): die Statusleiste, in die Plugins selbst einhängen. */
  get statusBar(): { readonly containerEl: HTMLElement } {
    return { containerEl: workbenchOf(this).statusBarContainerEl };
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
        canvasViews: { canvas: () => createEmbeddedCanvas(this, document) },
        graphViews: createGraphViews(),
        savedWorkspaces: () => workbench.savedWorkspaces,
        openSearch: (query) => {
          const runtime = services.get(this)?.workspace;
          if (!runtime) return;
          openSearch(runtime, query).catch((error: unknown) => console.error(error));
        },
        revealFile: (path) => {
          const runtime = services.get(this)?.workspace;
          if (!runtime) return;
          revealInFileExplorer(runtime, path).catch((error: unknown) => console.error(error));
        },
      });
      withApp(internalPlugins, this);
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
        throw new Error(t('pluginErrors.needsVault'));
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

  /** Inoffiziell: der geltende Akzent als `#rrggbb`. */
  getAccentColor(): string {
    return workbenchOf(this).appearance.accentColor();
  }

  /** Inoffiziell: setzt den Akzent als `#rrggbb`, `''` für den des Themes (Style Settings). */
  setAccentColor(color: string): void {
    workbenchOf(this)
      .appearance.setAccentColor(color)
      .catch((error: unknown) => console.error('Akzentfarbe nicht gespeichert:', error));
  }

  /** Inoffiziell: übernimmt die Schriftgröße; Mycel folgt `vault.setConfig` von selbst. */
  updateFontSize(): void {}

  /**
   * Inoffiziell: läuft nach dem Start, sobald das Layout steht. Homepage wickelt die Methode ein,
   * um dann die Startseite zu öffnen; ohne Plugin bleibt das wiederhergestellte Layout.
   */
  runOpeningBehavior(_behavior?: string): unknown {
    return undefined;
  }

  /** Inoffiziell: Neuigkeiten nach einem Update; Mycel zeigt sie nicht in einem Tab. */
  showReleaseNotes(_version?: string): void {}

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

/** Standardprogramm und Dateimanager; ohne Main-Prozess (Browser, Tests) ein Fehler in Klartext. */
function systemShellOf(app: App) {
  const shell = workbenchOf(app).systemShell;
  if (!shell) {
    throw new Error(t('pluginErrors.needsDesktop'));
  }
  return shell;
}

/** Pfad im Vault ohne Schrägstrich am Anfang, wie `normalizePath` ihn liefert. */
function vaultPath(path: string): string {
  return path.replace(/^\/+/, '');
}

/**
 * Setzt den Rückverweis `app`, den in Obsidian jedes große Objekt der App trägt. Plugins wickeln
 * Methoden von `workspace` oder `commands` ein und lesen darin `this.app`; ohne ihn scheiterten im
 * Smoke-Test fünf Plugins. Nicht aufzählbar, damit er beim Kopieren nicht mitkommt.
 */
function withApp<T extends object>(target: T, app: App): T {
  if (!Object.hasOwn(target, 'app')) {
    Object.defineProperty(target, 'app', { value: app, configurable: true });
  }
  return target;
}

/** Der Wert zu `app`, beim ersten Zugriff angelegt. */
function once<T>(map: AppMap<T>, app: App, create: () => T): T {
  let value = map.get(app);
  if (value === undefined) {
    value = create();
    map.set(app, value);
  }
  return value;
}

/** 16 Hex-Ziffern aus dem Vault-Pfad (zweimal FNV-1a); eine Kennung, keine Prüfsumme. */
function vaultId(path: string): string {
  const hash = (seed: number) => {
    let value = seed;
    for (let i = 0; i < path.length; i++) {
      value = Math.imul(value ^ path.charCodeAt(i), 0x01000193) >>> 0;
    }
    return value.toString(16).padStart(8, '0');
  };
  return hash(0x811c9dc5) + hash(0x050c5d1f);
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
    throw new Error(t('pluginErrors.needsVault'));
  }
  const workbench = workbenchOf(app);
  const vault = new Vault(source.vault, {
    ...(source.basePath === undefined ? {} : { basePath: source.basePath }),
    ...(source.configDir === undefined ? {} : { configDir: source.configDir }),
    ...(source.resourceBase === undefined ? {} : { resourceBase: source.resourceBase }),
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
  const operations = new FileOperations({
    vault: source.vault,
    workspace: source.workspace,
    metadataCache: source.metadataCache,
    // Wie im Dateibaum: Links ziehen mit, solange die Einstellung nicht ausdrücklich `false` ist.
    updateLinks: () => workbench.config.get('alwaysUpdateLinks') !== false,
  });
  result = {
    vault: withApp(vault, app),
    metadataCache: withApp(metadataCache, app),
    fileManager: withApp(
      new FileManager(
        vault,
        metadataCache,
        operations,
        () => workbench.filePrompts,
        (file) => workspace.getLeaf(false).openFile(file),
      ),
      app,
    ),
    workspace: withApp(workspace, app),
  };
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
