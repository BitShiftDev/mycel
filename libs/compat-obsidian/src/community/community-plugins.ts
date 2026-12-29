import { t } from '@mycel/i18n';
import {
  toDisposable,
  UNDO_SNAPSHOT_LIMIT,
  type Disposable,
  type IssueReportSection,
} from '@mycel/api-v2';
import { workbenchOf } from '../api/app-context';
import { attachCommunityPlugins } from '../api/plugins';
import type { App } from '../api/app';
import { pluginRegistrations, type Plugin, type PluginManifest } from '../api/plugin';
import { COMPAT_API_VERSION } from '../api/version';
import { isSafePluginId, parseEnabledPlugins, parseManifest } from '../loader/manifest';
import {
  DesktopOnlyPluginError,
  PluginLoader,
  PluginLoadCancelledError,
  PluginLoadError,
} from '../loader/plugin-loader';
import type { ModuleRequire } from '../loader/plugin-require';
import { analyzePluginSource, type PluginCapability } from './plugin-analysis';
import {
  checkPluginUpdate,
  preparePluginInstall,
  type InstalledPluginState,
  type PluginInstallPlan,
  type PluginReleaseSource,
  type PluginUpdateCheck,
  type PreparedInstall,
} from './plugin-install';
import { PluginSources, type PluginSource } from './plugin-sources';
import { savePluginViews } from './save-plugin-views';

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
  /** Releases auf GitHub; ohne sie lässt sich nichts installieren (Bauplan 9.2, Zeile 4). */
  readonly releases?: PluginReleaseSource;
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
  /** Herkunft, wenn Mycel das Plugin aus einem Release installiert hat. */
  readonly source: PluginSource | null;
  /** Ergebnis der letzten Suche nach Updates, `null` ohne Suche. */
  readonly update: PluginUpdateCheck | null;
}

/**
 * Ausgang von {@link CommunityPlugins.uninstall}. `restore` nimmt es zurück; `null`, wenn der Ordner
 * für eine Kopie im Speicher zu groß war.
 */
export type PluginUninstallResult =
  | { readonly state: 'removed'; readonly restore: (() => Promise<void>) | null }
  | { readonly state: 'needs-confirmation'; readonly size: number }
  | { readonly state: 'missing' };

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
 * Vault in beiden Apps dieselben Plugins nutzt. Sonst schreibt die Verwaltung in `.obsidian/` nur
 * Plugins, die der Nutzer aus einem Release installiert, aktualisiert oder entfernt, also dasselbe
 * wie Obsidian an dieser Stelle; die Herkunft steht in `.mycel/` (Bauplan 7; Bauplan 9.2,
 * Zeile 4).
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
  private readonly desktopOnly = new Set<string>();
  private readonly capabilityCache = new Map<string, Promise<PluginCapability[]>>();
  private readonly listeners = new Set<() => void>();
  private readonly sources: PluginSources;
  private readonly updates = new Map<string, PluginUpdateCheck>();
  private checking = false;
  private queue: Promise<unknown> = Promise.resolve();
  private disposed = false;

  constructor(private readonly options: CommunityPluginsOptions) {
    // Im Getter des Objektliterals unten wäre `this` das Literal, nicht die Verwaltung.
    const manager = this;
    this.configDir = options.configDir ?? DEFAULT_CONFIG_DIR;
    this.sources = new PluginSources(workbenchOf(options.app).vault);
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
      onChange: (listener) => manager.onChange(listener),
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
        source: this.sources.get(id),
        update: this.updates.get(id) ?? null,
      }))
      .sort((a, b) => (a.manifest?.name ?? a.id).localeCompare(b.manifest?.name ?? b.id));
  }

  /** IDs aus `community-plugins.json` in Ladereihenfolge. */
  enabledIds(): readonly string[] {
    return [...this.enabled];
  }

  /**
   * Fehler aktivierter Plugins, die beim letzten Versuch nicht geladen werden konnten. Reine
   * Desktop-Plugins gehören auf dem Handy nicht dazu; ihren Grund nennen die Einstellungen.
   */
  failures(): { readonly id: string; readonly message: string }[] {
    return [...this.errors]
      .filter(([id]) => !this.desktopOnly.has(id))
      .map(([id, message]) => ({ id, message }));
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

  /**
   * Beitrag zum Fehlerbericht (Bauplan 9.2, Zeile 5; Bauplan 11): Version der Plugin-API, Modus,
   * die aktivierten Plugins mit Version und Ladezustand und die fehlenden Symbole. Installierte,
   * aber nicht aktivierte Plugins bleiben draußen; sie können nichts verursacht haben.
   */
  issueReport(): IssueReportSection {
    return {
      compatVersion: COMPAT_API_VERSION,
      pluginsRestricted: this.restricted,
      plugins: this.plugins()
        .filter((info) => info.enabled)
        .map((info) => ({
          id: info.id,
          name: info.manifest?.name ?? info.id,
          version: info.manifest?.version ?? 'unbekannt',
          loaded: info.loaded,
          loading: info.loading,
          error: info.error,
        })),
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
        for (const id of this.runningIds()) await this.saveAndUnload(id);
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
        await this.saveAndUnload(id);
        this.errors.delete(id);
      }
    });
  }

  /** Ob sich Plugins aus Releases installieren lassen (in Mycel immer, in Tests nach Wahl). */
  get canInstall(): boolean {
    return this.options.releases !== undefined;
  }

  /** Läuft gerade eine Suche nach Updates? */
  get checkingUpdates(): boolean {
    return this.checking;
  }

  /**
   * Lädt den neuesten Release eines Repos und prüft ihn; geschrieben wird erst mit
   * {@link install}, nachdem der Nutzer zugestimmt hat (Bauplan 6.4).
   */
  prepareInstall(input: string): Promise<PreparedInstall> {
    const { releases } = this.options;
    if (!releases) {
      return Promise.resolve({ ok: false, message: t('pluginLoading.cannotInstallHere') });
    }
    return preparePluginInstall(releases, input, (id) => this.installedState(id));
  }

  /** Wie {@link prepareInstall} für das Repo, aus dem ein Plugin stammt. */
  prepareUpdate(id: string): Promise<PreparedInstall> {
    const source = this.sources.get(id);
    if (!source) {
      return Promise.resolve({
        ok: false,
        message: t('pluginLoading.originUnknown'),
      });
    }
    return this.prepareInstall(source.repo);
  }

  /**
   * Schreibt `manifest.json`, `main.js` und `styles.css` nach `.obsidian/plugins/<id>/`, wie
   * Obsidian an derselben Stelle (Bauplan 9.2, Zeile 4); `data.json` und andere Dateien des Plugins
   * bleiben. Ein laufendes Plugin wird vorher entladen und danach mit dem neuen Code geladen.
   * Mit `enable` landet es in `community-plugins.json`; geladen wird es nur außerhalb des
   * eingeschränkten Modus.
   */
  install(plan: PluginInstallPlan, options: { readonly enable?: boolean } = {}): Promise<void> {
    return this.enqueue(async () => {
      const { vault } = workbenchOf(this.options.app);
      const { id } = plan.manifest;
      const dir = this.pluginDir(this.installed.get(id)?.folder ?? id);
      await this.saveAndUnload(id);
      // Code vor dem Manifest: Bricht das Schreiben ab, passt das alte Manifest eher zum Rest.
      await vault.write(`${dir}/main.js`, plan.files.main);
      if (plan.files.styles !== null) {
        await vault.write(`${dir}/styles.css`, plan.files.styles);
      } else if (await vault.stat(`${dir}/styles.css`)) {
        await vault.trash(`${dir}/styles.css`);
      }
      await vault.write(`${dir}/manifest.json`, plan.files.manifest);
      await this.sources.set(id, {
        repo: plan.repo,
        version: plan.manifest.version,
        tag: plan.tag,
        installedAt: new Date().toISOString(),
      });
      this.updates.delete(id);
      this.errors.delete(id);
      await this.scan();
      if (options.enable && !this.enabled.includes(id)) {
        this.enabled = [...this.enabled, id];
        await this.writeEnabled();
      }
      if (this.enabled.includes(id) && !this.restricted) await this.loadOne(id);
    });
  }

  /**
   * Entlädt und deaktiviert ein Plugin und legt seinen Ordner in den Papierkorb. Rückgängig geht
   * über eine Kopie im Speicher (Leitlinie „Rückgängig statt Rückfrage“); ist der Ordner dafür zu
   * groß, passiert nichts, bis `withoutUndo` gesetzt ist.
   */
  uninstall(
    id: string,
    options: { readonly withoutUndo?: boolean } = {},
  ): Promise<PluginUninstallResult> {
    return this.enqueue<PluginUninstallResult>(async () => {
      const entry = this.installed.get(id);
      if (!entry) return { state: 'missing' };
      const { vault } = workbenchOf(this.options.app);
      const dir = this.pluginDir(entry.folder);
      const files = await this.collectFiles(dir);
      const size = files.reduce((sum, file) => sum + file.size, 0);
      if (size > UNDO_SNAPSHOT_LIMIT && !options.withoutUndo) {
        return { state: 'needs-confirmation', size };
      }
      const snapshot =
        size > UNDO_SNAPSHOT_LIMIT
          ? null
          : await Promise.all(
              files.map(async (file) => ({
                path: file.path,
                data: await vault.readBinary(file.path),
              })),
            );
      const wasEnabled = this.enabled.includes(id);
      const source = this.sources.get(id);

      await this.saveAndUnload(id);
      await vault.trash(dir);
      if (wasEnabled) {
        this.enabled = this.enabled.filter((item) => item !== id);
        await this.writeEnabled();
      }
      await this.sources.delete(id);
      this.errors.delete(id);
      this.updates.delete(id);
      await this.scan();

      const restore = snapshot
        ? () =>
            this.enqueue(async () => {
              for (const file of snapshot) await vault.writeBinary(file.path, file.data);
              if (source) await this.sources.set(id, source);
              await this.scan();
              if (wasEnabled && !this.enabled.includes(id)) {
                this.enabled = [...this.enabled, id];
                await this.writeEnabled();
                if (!this.restricted) await this.loadOne(id);
              }
            })
        : null;
      return { state: 'removed', restore };
    }).then((result) => result ?? { state: 'missing' });
  }

  /**
   * Sucht für jedes Plugin mit bekannter Herkunft nach einer neueren Version, eins nach dem
   * anderen. Erreicht die Suche die Grenze der GitHub-API, bricht sie ab.
   */
  async checkForUpdates(): Promise<void> {
    const { releases } = this.options;
    if (!releases || this.checking || this.disposed) return;
    this.checking = true;
    this.notify();
    try {
      for (const [id, entry] of [...this.installed]) {
        const source = this.sources.get(id);
        if (!source || !entry.manifest || this.disposed) continue;
        const result = await checkPluginUpdate(releases, source.repo, entry.manifest.version);
        this.updates.set(id, result);
        this.notify();
        if (result.state === 'failed' && result.code === 'rate-limited') break;
      }
    } finally {
      this.checking = false;
      if (!this.disposed) this.notify();
    }
  }

  /** Entlädt alle Plugins; danach nimmt die Verwaltung keine Aufträge mehr an. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.unloadAll();
    this.listeners.clear();
  }

  private enqueue<T = void>(task: () => Promise<T>): Promise<T | undefined> {
    const run = async () => {
      if (this.disposed) return undefined;
      try {
        return await task();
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

  private installedState(id: string): InstalledPluginState | null {
    const entry = this.installed.get(id);
    if (!entry) return null;
    return { version: entry.manifest?.version ?? '', repo: this.sources.get(id)?.repo ?? null };
  }

  /** Alle Dateien unter einem Ordner mit Größe, für die Kopie beim Deinstallieren. */
  private async collectFiles(dir: string): Promise<{ path: string; size: number }[]> {
    const { vault } = workbenchOf(this.options.app);
    const { files, folders } = await vault.list(dir);
    const own = await Promise.all(
      files.map(async (path) => ({ path, size: (await vault.stat(path))?.size ?? 0 })),
    );
    const nested = await Promise.all(folders.map((folder) => this.collectFiles(folder)));
    return [...own, ...nested.flat()];
  }

  private async scan(): Promise<void> {
    const { vault } = workbenchOf(this.options.app);
    await this.sources.load();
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
        return {
          folder,
          manifest: null,
          manifestError: t('pluginLoading.fileMissing', { file: 'manifest.json' }),
        };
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
      : Promise.reject(
          new PluginLoadError(id, t('pluginLoading.folderMissing', { folder: this.pluginDir(id) })),
        );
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
    if (slow) this.loader.releaseViews(id);
    // Inzwischen entladen, etwa beim Wechsel des Vaults: nichts melden.
    if (slow && this.loader.loadingIds().includes(id)) report('waiting');
  }

  private recordFailure(id: string, error: unknown): void {
    const loadError =
      error instanceof PluginLoadError
        ? error
        : new PluginLoadError(id, messageOf(error), { cause: error });
    this.errors.set(id, loadError.message);
    if (loadError instanceof DesktopOnlyPluginError) {
      this.desktopOnly.add(id);
      return;
    }
    // Der Stacktrace aus `cause` hilft beim Melden des Fehlers (Bauplan 11).
    console.error(loadError, loadError.cause);
  }

  /** Entlädt ein Plugin, nachdem seine offenen Dateien gesichert sind. */
  private async saveAndUnload(id: string): Promise<void> {
    const plugin = this.loader.getPlugin(id);
    if (plugin) await savePluginViews(this.options.app, plugin);
    this.unloadOne(id);
  }

  private unloadOne(id: string): void {
    try {
      this.loader.unload(id);
    } catch (error) {
      console.error(`Plugin "${id}" ließ sich nicht sauber entladen:`, error);
    }
  }

  /** Beim Schließen des Vaults sind alle Tabs schon zu und ihre Dateien gesichert. */
  private unloadAll(): void {
    for (const id of this.runningIds()) this.unloadOne(id);
  }

  /** Geladene und noch ladende Plugins, das zuletzt geladene zuerst. */
  private runningIds(): string[] {
    return [...this.loader.loadedIds(), ...this.loader.loadingIds()].reverse();
  }
}
