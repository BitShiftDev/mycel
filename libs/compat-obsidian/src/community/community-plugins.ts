import { toDisposable, type Disposable } from '@mycel/api-v2';
import { workbenchOf } from '../api/app-context';
import { attachCommunityPlugins } from '../api/plugins';
import type { App } from '../api/app';
import { pluginRegistrations, type Plugin, type PluginManifest } from '../api/plugin';
import { isSafePluginId, parseEnabledPlugins, parseManifest } from '../loader/manifest';
import { PluginLoader, PluginLoadCancelledError, PluginLoadError } from '../loader/plugin-loader';
import type { ModuleRequire } from '../loader/plugin-require';
import { analyzePluginSource, type PluginCapability } from './plugin-analysis';

/**
 * Ob der Nutzer Community-Plugins für den geöffneten Vault erlaubt hat (Bauplan 6.4). Die Antwort
 * liegt außerhalb des Vaults: Sonst könnte ein fremder Vault sich selbst das Vertrauen aussprechen.
 */
export interface PluginTrust {
  isTrusted(): boolean;
  setTrusted(trusted: boolean): void;
}

export interface CommunityPluginsOptions {
  readonly app: App;
  readonly trust: PluginTrust;
  /** Electrons natives `require` für `electron` und Node-Module (Bauplan 4.1, Regel 6). */
  readonly nativeRequire: ModuleRequire;
  /** Die eine Instanz je `@codemirror/*`- und `@lezer/*`-Paket (Bauplan 4.1, Regel 7). */
  readonly sharedModules?: ReadonlyMap<string, unknown>;
  /** Konfigurationsordner im Vault; Standard `.obsidian` (Bauplan 7). */
  readonly configDir?: string;
  /** Wie lange auf das `onload()` eines Plugins gewartet wird; Standard {@link LOAD_WAIT_MS}. */
  readonly loadWaitMs?: number;
  /** Für Hinweise an den Nutzer, wenn ein Plugin länger braucht als {@link loadWaitMs}. */
  readonly onSlowLoad?: (event: SlowLoadEvent) => void;
}

/**
 * Wie lange die Verwaltung auf das `onload()` eines Plugins wartet, bevor sie die nächsten lädt.
 * Das Plugin selbst läuft weiter.
 */
export const LOAD_WAIT_MS = 5_000;

/**
 * Ein Plugin, das länger als die Wartezeit braucht: erst `waiting`, am Ende `loaded` oder
 * `failed`. Wird es vorher entladen, kommt nichts mehr.
 */
export interface SlowLoadEvent {
  readonly id: string;
  readonly name: string;
  readonly state: 'waiting' | 'loaded' | 'failed';
}

/** Ein installiertes Plugin, wie es die Einstellungen zeigen. */
export interface CommunityPluginInfo {
  /** Manifest-ID; ohne gültiges Manifest der Ordnername. */
  readonly id: string;
  readonly folder: string;
  /** `null`, wenn `manifest.json` fehlt oder ungültig ist; dann steht der Grund in `error`. */
  readonly manifest: PluginManifest | null;
  /** Steht in `community-plugins.json`. */
  readonly enabled: boolean;
  readonly loaded: boolean;
  /** `onload()` läuft noch. */
  readonly loading: boolean;
  readonly error: string | null;
}

/**
 * Zustand eines Plugins für Smoke-Test und Fehlerbericht (Bauplan 10, Schritt 2; Bauplan 11):
 * ob es läuft, woran es scheiterte und was es angemeldet hat.
 */
export interface CommunityPluginDiagnostics {
  readonly id: string;
  readonly enabled: boolean;
  readonly loaded: boolean;
  readonly loading: boolean;
  readonly error: string | null;
  readonly commands: readonly string[];
  readonly viewTypes: readonly string[];
}

export interface CommunityPluginsDiagnostics {
  readonly restricted: boolean;
  readonly plugins: readonly CommunityPluginDiagnostics[];
  /** Symbole aus `obsidian`, die Plugins abgefragt haben, die es aber noch nicht gibt. */
  readonly missingSymbols: readonly string[];
}

interface InstalledPlugin {
  readonly folder: string;
  readonly manifest: PluginManifest | null;
  readonly manifestError: string | null;
}

const DEFAULT_CONFIG_DIR = '.obsidian';

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Ob `task` nach `milliseconds` noch läuft; erfüllt sich spätestens dann. */
async function outlasts(task: Promise<unknown>, milliseconds: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(true), milliseconds);
  });
  try {
    return await Promise.race([task.then(() => false), expired]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verwaltet die Community-Plugins des geöffneten Vaults: was installiert ist
 * (`<configDir>/plugins/*`), was aktiviert ist (`community-plugins.json`) und was gerade läuft.
 *
 * Standard ist der eingeschränkte Modus (Bauplan 6.4): Solange {@link PluginTrust} den Vault nicht
 * freigibt, lädt nichts. Aktivieren und Deaktivieren schreibt `community-plugins.json`, damit der
 * Vault in beiden Apps dieselben Plugins nutzt; sonst schreibt die Verwaltung nichts in
 * `.obsidian/` (Bauplan 7).
 *
 * Alle Änderungen laufen nacheinander, damit schnelles Umschalten keine halb geladenen Plugins
 * hinterlässt. Auf ein `onload()` wartet die Verwaltung aber nur eine begrenzte Zeit: Sonst hielte
 * ein hängendes Plugin alle folgenden und `onLayoutReady` auf. Das betrifft auch Plugins, die in
 * `onload()` selbst auf `onLayoutReady` warten. Danach lädt das Plugin nebenher weiter und lässt
 * sich wie jedes andere deaktivieren. Gegen eine Endlosschleife ohne `await` hilft das nicht.
 */
export class CommunityPlugins {
  private readonly loader: PluginLoader;
  private readonly configDir: string;
  private installed = new Map<string, InstalledPlugin>();
  private enabled: string[] = [];
  private readonly errors = new Map<string, string>();
  private readonly capabilityCache = new Map<string, Promise<PluginCapability[]>>();
  private readonly listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private disposed = false;

  constructor(private readonly options: CommunityPluginsOptions) {
    // Im Getter des Objektliterals unten wäre `this` das Literal, nicht die Verwaltung.
    const manager = this;
    this.configDir = options.configDir ?? DEFAULT_CONFIG_DIR;
    this.loader = new PluginLoader({
      app: options.app,
      configDir: this.configDir,
      nativeRequire: options.nativeRequire,
      ...(options.sharedModules === undefined ? {} : { sharedModules: options.sharedModules }),
    });
    // `app.plugins` für Plugins, die einander finden wollen (Bauplan 6.2, Stufe 3).
    attachCommunityPlugins(options.app, {
      get restricted() {
        return manager.restricted;
      },
      manifests: () =>
        [...manager.installed.values()].flatMap((entry) =>
          entry.manifest ? [entry.manifest] : [],
        ),
      enabledIds: () => manager.enabledIds(),
      loadedIds: () => manager.loader.loadedIds(),
      getPlugin: (id) => manager.getPlugin(id),
      setEnabled: (id, enabled) => manager.setEnabled(id, enabled),
      refresh: () => manager.refresh(),
    });
  }

  /** Eingeschränkter Modus: Plugins bleiben aus, bis der Nutzer dem Vault vertraut. */
  get restricted(): boolean {
    return !this.options.trust.isTrusted();
  }

  /** Installierte Plugins, sortiert nach Namen. */
  plugins(): CommunityPluginInfo[] {
    return [...this.installed.entries()]
      .map(([id, entry]) => ({
        id,
        folder: entry.folder,
        manifest: entry.manifest,
        enabled: this.enabled.includes(id),
        loaded: this.loader.getPlugin(id) !== undefined,
        loading: this.loader.loadingIds().includes(id),
        error: entry.manifestError ?? this.errors.get(id) ?? null,
      }))
      .sort((a, b) => (a.manifest?.name ?? a.id).localeCompare(b.manifest?.name ?? b.id));
  }

  /** IDs aus `community-plugins.json` in Ladereihenfolge. */
  enabledIds(): readonly string[] {
    return [...this.enabled];
  }

  /** Fehler aktivierter Plugins, die beim letzten Versuch nicht geladen werden konnten. */
  failures(): { readonly id: string; readonly message: string }[] {
    return [...this.errors].map(([id, message]) => ({ id, message }));
  }

  getPlugin(id: string): Plugin | undefined {
    return this.loader.getPlugin(id);
  }

  /** Symbole aus `obsidian`, die Plugins abgefragt haben, die es aber noch nicht gibt. */
  missingSymbols(): string[] {
    return this.loader.missingSymbols();
  }

  /** Momentaufnahme aller installierten Plugins für Smoke-Test und Fehlerbericht. */
  diagnostics(): CommunityPluginsDiagnostics {
    return {
      restricted: this.restricted,
      plugins: this.plugins().map((info) => {
        const plugin = this.loader.getPlugin(info.id);
        return {
          id: info.id,
          enabled: info.enabled,
          loaded: info.loaded,
          loading: info.loading,
          error: info.error,
          ...(plugin ? pluginRegistrations(plugin) : { commands: [], viewTypes: [] }),
        };
      }),
      missingSymbols: this.missingSymbols(),
    };
  }

  /** Meldet jede Änderung an Installation, Aktivierung, Ladezustand oder Modus. */
  onChange(listener: () => void): Disposable {
    this.listeners.add(listener);
    return toDisposable(() => this.listeners.delete(listener));
  }

  /**
   * Hinweise der statischen Analyse zu `main.js` (Bauplan 6.4); je Plugin nur einmal berechnet,
   * weil gebündelte Plugins mehrere Megabyte groß sein können.
   */
  capabilities(id: string): Promise<PluginCapability[]> {
    const entry = this.installed.get(id);
    if (!entry) return Promise.resolve([]);
    let result = this.capabilityCache.get(entry.folder);
    if (!result) {
      const { vault } = workbenchOf(this.options.app);
      const mainPath = `${this.pluginDir(entry.folder)}/main.js`;
      result = vault
        .read(mainPath)
        .then(analyzePluginSource)
        .catch(() => []);
      this.capabilityCache.set(entry.folder, result);
    }
    return result;
  }

  /** Liest Plugin-Ordner und `community-plugins.json` neu ein. */
  refresh(): Promise<void> {
    return this.enqueue(() => this.scan());
  }

  /**
   * Liest den Vault ein und lädt die aktivierten Plugins, sofern der Vault vertraut ist. Ein
   * fehlerhaftes Plugin hält die übrigen nicht auf; sein Fehler steht in {@link failures}.
   */
  start(): Promise<void> {
    return this.enqueue(async () => {
      await this.scan();
      if (!this.restricted) await this.loadEnabled();
    });
  }

  /**
   * Schaltet den eingeschränkten Modus. Aus: aktivierte Plugins laden. An: alle Plugins entladen.
   * Ob der Nutzer vorher gewarnt wurde, entscheidet der Aufrufer.
   */
  setRestricted(restricted: boolean): Promise<void> {
    return this.enqueue(async () => {
      this.options.trust.setTrusted(!restricted);
      if (restricted) {
        this.unloadAll();
        this.errors.clear();
      } else {
        await this.loadEnabled();
      }
    });
  }

  /**
   * Aktiviert oder deaktiviert ein Plugin und schreibt `community-plugins.json`. Außerhalb des
   * eingeschränkten Modus wird es sofort geladen bzw. entladen.
   */
  setEnabled(id: string, enabled: boolean): Promise<void> {
    return this.enqueue(async () => {
      if (enabled === this.enabled.includes(id)) return;
      this.enabled = enabled ? [...this.enabled, id] : this.enabled.filter((item) => item !== id);
      await this.writeEnabled();
      if (enabled) {
        if (!this.restricted) await this.loadOne(id);
      } else {
        this.unloadOne(id);
        this.errors.delete(id);
      }
    });
  }

  /** Entlädt alle Plugins; danach nimmt die Verwaltung keine Aufträge mehr an. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unloadAll();
    this.listeners.clear();
  }

  private enqueue(task: () => Promise<void>): Promise<void> {
    const run = async () => {
      if (this.disposed) return;
      try {
        await task();
      } finally {
        if (!this.disposed) this.notify();
      }
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private notify(): void {
    for (const listener of [...this.listeners]) {
      try {
        listener();
      } catch (error) {
        console.error('Fehler in einem Beobachter der Community-Plugins:', error);
      }
    }
  }

  private pluginDir(folder: string): string {
    return `${this.configDir}/plugins/${folder}`;
  }

  private async scan(): Promise<void> {
    const { vault } = workbenchOf(this.options.app);
    const enabledPath = `${this.configDir}/community-plugins.json`;
    this.enabled = (await vault.stat(enabledPath))
      ? parseEnabledPlugins(await vault.read(enabledPath), enabledPath).filter(isSafePluginId)
      : [];

    const pluginsDir = `${this.configDir}/plugins`;
    const folders =
      (await vault.stat(pluginsDir))?.type === 'folder'
        ? (await vault.list(pluginsDir)).folders.map((path) => path.split('/').pop() ?? path)
        : [];

    const installed = new Map<string, InstalledPlugin>();
    for (const folder of folders.filter(isSafePluginId).sort()) {
      const entry = await this.readInstalled(folder);
      const id = entry.manifest?.id ?? folder;
      if (!installed.has(id)) installed.set(id, entry);
    }
    this.installed = installed;
    this.capabilityCache.clear();
  }

  private async readInstalled(folder: string): Promise<InstalledPlugin> {
    const { vault } = workbenchOf(this.options.app);
    const path = `${this.pluginDir(folder)}/manifest.json`;
    try {
      if (!(await vault.stat(path))) {
        return { folder, manifest: null, manifestError: 'manifest.json fehlt.' };
      }
      const manifest = parseManifest(await vault.read(path), path);
      return {
        folder,
        manifest: { ...manifest, dir: this.pluginDir(folder) },
        manifestError: null,
      };
    } catch (error) {
      return { folder, manifest: null, manifestError: messageOf(error) };
    }
  }

  private async writeEnabled(): Promise<void> {
    const { vault } = workbenchOf(this.options.app);
    const path = `${this.configDir}/community-plugins.json`;
    await vault.write(path, `${JSON.stringify(this.enabled, null, 2)}\n`);
  }

  private async loadEnabled(): Promise<void> {
    for (const id of this.enabled) {
      if (this.disposed) return;
      if (!this.loader.getPlugin(id) && !this.loader.loadingIds().includes(id)) {
        await this.loadOne(id);
      }
    }
  }

  /**
   * Lädt ein Plugin und wartet auf sein `onload()` höchstens die Wartezeit. Das Ergebnis, ob
   * Erfolg oder Fehler, wird in jedem Fall festgehalten.
   */
  private async loadOne(id: string): Promise<void> {
    this.errors.delete(id);
    const entry = this.installed.get(id);
    let slow = false;
    const report = (state: SlowLoadEvent['state']) => {
      if (this.disposed) return;
      this.options.onSlowLoad?.({ id, name: entry?.manifest?.name ?? id, state });
    };
    let onloadStarted = () => {};
    const started = new Promise<void>((resolve) => (onloadStarted = resolve));
    const load = entry
      ? this.loader.load(entry.folder, onloadStarted)
      : Promise.reject(new PluginLoadError(id, `Ordner ${this.pluginDir(id)} fehlt.`));
    const settled = load.then(
      () => {
        if (!slow) return;
        report('loaded');
        if (!this.disposed) this.notify();
      },
      (error: unknown) => {
        if (error instanceof PluginLoadCancelledError) return;
        this.recordFailure(id, error);
        if (!slow) return;
        report('failed');
        if (!this.disposed) this.notify();
      },
    );

    // Die Zeit zählt erst ab `onload()`: Vorher, beim Lesen der Dateien, lässt sich noch nichts
    // entladen.
    await Promise.race([started, settled]);
    slow = await outlasts(settled, this.options.loadWaitMs ?? LOAD_WAIT_MS);
    // Inzwischen entladen, etwa beim Wechsel des Vaults: nichts melden.
    if (slow && this.loader.loadingIds().includes(id)) report('waiting');
  }

  private recordFailure(id: string, error: unknown): void {
    const loadError =
      error instanceof PluginLoadError
        ? error
        : new PluginLoadError(id, messageOf(error), { cause: error });
    this.errors.set(id, loadError.message);
    // Der Stacktrace aus `cause` hilft beim Melden des Fehlers (Bauplan 11).
    console.error(loadError, loadError.cause);
  }

  private unloadOne(id: string): void {
    try {
      this.loader.unload(id);
    } catch (error) {
      console.error(`Plugin "${id}" ließ sich nicht sauber entladen:`, error);
    }
  }

  private unloadAll(): void {
    const ids = [...this.loader.loadedIds(), ...this.loader.loadingIds()];
    for (const id of ids.reverse()) this.unloadOne(id);
  }
}
