import { t } from '@mycel/i18n';
import { workbenchOf } from '../api/app-context';
import type { App } from '../api/app';
import { loadComponentAsync } from '../api/component';
import { Platform } from '../api/platform';
import { holdViews, Plugin, releaseViews, type PluginManifest } from '../api/plugin';
import { COMPAT_API_VERSION, compareVersions } from '../api/version';
import { createElement } from '../dom/create-element';
import { installLegacyCodeMirror } from '../api/legacy-codemirror';
import { installDomExtensions } from '../dom/dom-extensions';
import { installElectronGlobal } from '../api/electron-bridge';
import { provideLocalFiles, provideNodeModules, type LocalFiles } from '../vault/data-adapter';
import { createObsidianModule } from '../obsidian-module';
import { evaluateCommonJs } from './evaluate-common-js';
import { isSafePluginId, parseEnabledPlugins, parseManifest } from './manifest';
import { createPluginRequire, type ModuleRequire } from './plugin-require';

export interface PluginLoaderOptions {
  readonly app: App;
  /** Konfigurationsordner im Vault, gelesen wie in Bauplan 7 beschrieben. */
  readonly configDir?: string;
  /** Die eine Instanz je `@codemirror/*`- und `@lezer/*`-Paket (Bauplan 4.1, Regel 7). */
  readonly sharedModules?: ReadonlyMap<string, unknown>;
  /** Electrons natives `require` für `electron` und Node-Module (Bauplan 4.1, Regel 6). */
  readonly nativeRequire: ModuleRequire;
}

/** Ein Plugin ließ sich nicht laden; `cause` ist der ursprüngliche Fehler. */
export class PluginLoadError extends Error {
  constructor(
    readonly pluginId: string,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(t('pluginLoading.failed', { id: pluginId, reason: message }), options);
    this.name = 'PluginLoadError';
  }
}

/** Laut Manifest läuft das Plugin nicht auf dem Handy; das ist kein Fehler. */
export class DesktopOnlyPluginError extends PluginLoadError {
  constructor(pluginId: string) {
    super(pluginId, t('pluginLoading.desktopOnly'));
    this.name = 'DesktopOnlyPluginError';
  }
}

/** Das Plugin wurde entladen, bevor sein `onload()` fertig war. */
export class PluginLoadCancelledError extends PluginLoadError {
  constructor(pluginId: string) {
    super(pluginId, t('pluginLoading.cancelled'));
    this.name = 'PluginLoadCancelledError';
  }
}

export type PluginLoadResult =
  | { readonly id: string; readonly ok: true; readonly plugin: Plugin }
  | { readonly id: string; readonly ok: false; readonly error: PluginLoadError };

interface LoadedPlugin {
  readonly plugin: Plugin;
  readonly styleEl: HTMLStyleElement | null;
}

const DEFAULT_CONFIG_DIR = '.obsidian';

/**
 * Lädt Community-Plugins aus dem Vault (Bauplan 6.1): Manifest prüfen, `main.js` als CommonJS mit
 * eigenem `require` ausführen, Plugin-Klasse instanziieren, `onload()` abwarten, `styles.css`
 * einhängen. Beim Entladen räumt `Component` alles auf, was das Plugin angemeldet hat.
 *
 * Ob Plugins überhaupt laufen dürfen (eingeschränkter Modus, Bauplan 6.4), entscheidet der
 * Aufrufer, nicht der Loader.
 */
export class PluginLoader {
  private readonly loaded = new Map<string, LoadedPlugin>();
  /** Plugins, deren `onload()` noch läuft. */
  private readonly loading = new Map<string, LoadedPlugin>();
  private readonly missing = new Set<string>();
  private readonly obsidianModule = createObsidianModule({
    onMissingSymbol: (name) => this.missing.add(name),
  });
  private readonly configDir: string;

  constructor(private readonly options: PluginLoaderOptions) {
    this.configDir = options.configDir ?? DEFAULT_CONFIG_DIR;
    // Die globalen Helfer müssen vor dem ersten Plugin existieren (Bauplan 6.3).
    const win = workbenchOf(options.app).document.defaultView;
    if (win) {
      installDomExtensions(win as Window & typeof globalThis);
      installLegacyCodeMirror(win);
      installElectronGlobal(win, options.nativeRequire);
    }
    const nativeRequire = options.nativeRequire;
    // Auf dem Handy gibt es kein Node; `adapter.fs` fehlt dort wie bei Obsidian.
    provideNodeModules(Platform.isMobile ? null : nativeRequire);
    provideLocalFiles(
      Platform.isMobile ? null : () => (nativeRequire('fs') as { promises: LocalFiles }).promises,
    );
  }

  /** IDs aus `community-plugins.json`; ohne Datei keine. */
  async enabledPluginIds(): Promise<string[]> {
    const { vault } = workbenchOf(this.options.app);
    const path = `${this.configDir}/community-plugins.json`;
    if (!(await vault.stat(path))) return [];
    return parseEnabledPlugins(await vault.read(path), path);
  }

  /**
   * Lädt alle aktivierten Plugins nacheinander. Ein fehlerhaftes Plugin hält die übrigen nicht
   * auf; sein Fehler steht im Ergebnis.
   */
  async loadEnabled(): Promise<PluginLoadResult[]> {
    const results: PluginLoadResult[] = [];
    for (const id of await this.enabledPluginIds()) {
      try {
        results.push({ id, ok: true, plugin: await this.load(id) });
      } catch (error) {
        const loadError =
          error instanceof PluginLoadError
            ? error
            : new PluginLoadError(id, String(error), { cause: error });
        results.push({ id, ok: false, error: loadError });
      }
    }
    return results;
  }

  /**
   * Lädt das Plugin im Ordner `<configDir>/plugins/<folder>`. Erfüllt sich erst, wenn `onload()`
   * fertig ist; wird das Plugin vorher entladen, wirft es {@link PluginLoadCancelledError}.
   *
   * @param onOnloadStart läuft unmittelbar vor `onload()`; ab da steht das Plugin in
   *   {@link loadingIds} und lässt sich entladen.
   */
  async load(folder: string, onOnloadStart?: () => void): Promise<Plugin> {
    if (!isSafePluginId(folder))
      throw new PluginLoadError(folder, t('pluginLoading.invalidFolder'));
    const { vault, document, appearance } = workbenchOf(this.options.app);
    const dir = `${this.configDir}/plugins/${folder}`;

    const manifest = await this.readManifest(folder, dir);
    this.checkNotLoaded(manifest.id);
    if (manifest.isDesktopOnly && Platform.isMobile) {
      throw new DesktopOnlyPluginError(manifest.id);
    }
    if (compareVersions(manifest.minAppVersion, COMPAT_API_VERSION) > 0) {
      throw new PluginLoadError(
        manifest.id,
        t('pluginLoading.needsApi', {
          needed: manifest.minAppVersion,
          provided: COMPAT_API_VERSION,
        }),
      );
    }

    const mainPath = `${dir}/main.js`;
    if (!(await vault.stat(mainPath)))
      throw new PluginLoadError(manifest.id, t('pluginLoading.fileMissing', { file: 'main.js' }));
    const source = await vault.read(mainPath);
    const PluginClass = this.evaluate(manifest, source);

    let plugin: Plugin;
    try {
      plugin = new PluginClass(this.options.app, manifest);
    } catch (error) {
      throw new PluginLoadError(
        manifest.id,
        t('pluginLoading.threw', {
          place: t('pluginLoading.constructorName'),
          reason: String(error),
        }),
        {
          cause: error,
        },
      );
    }

    const stylesPath = `${dir}/styles.css`;
    const styleEl = (await vault.stat(stylesPath))
      ? createElement(document, 'style', {
          text: await vault.read(stylesPath),
          attr: { 'data-plugin-id': manifest.id },
        })
      : null;
    // Ein zweiter Aufruf kann inzwischen weiter gekommen sein; die Prüfung oben liegt vor `await`.
    this.checkNotLoaded(manifest.id);
    // Vor Theme und Snippets, damit Nutzer-CSS gewinnt wie bei Obsidian (Bauplan 7, „Themes“).
    if (styleEl) document.head.insertBefore(styleEl, appearance.styleAnchor);

    const entry = { plugin, styleEl };
    this.loading.set(manifest.id, entry);
    holdViews(plugin);
    onOnloadStart?.();
    try {
      await loadComponentAsync(plugin);
      releaseViews(plugin);
    } catch (error) {
      if (this.loading.get(manifest.id) !== entry) throw new PluginLoadCancelledError(manifest.id);
      this.loading.delete(manifest.id);
      styleEl?.remove();
      throw new PluginLoadError(
        manifest.id,
        t('pluginLoading.threw', { place: 'onload()', reason: String(error) }),
        { cause: error },
      );
    }
    if (this.loading.get(manifest.id) !== entry) throw new PluginLoadCancelledError(manifest.id);
    this.loading.delete(manifest.id);

    this.loaded.set(manifest.id, entry);
    return plugin;
  }

  /**
   * Lässt offene Tabs nicht länger auf ein `onload()` warten, das noch läuft: Sie bekommen die
   * Views, die das Plugin bisher angemeldet hat.
   */
  releaseViews(id: string): void {
    const entry = this.loading.get(id);
    if (entry) releaseViews(entry.plugin);
  }

  /**
   * Entlädt ein Plugin und entfernt alles, was es angemeldet hat (Bauplan 6.1, Schritt 6), auch
   * wenn sein `onload()` noch läuft.
   */
  unload(id: string): void {
    const entry = this.loaded.get(id) ?? this.loading.get(id);
    if (!entry) return;
    this.loaded.delete(id);
    this.loading.delete(id);
    try {
      entry.plugin.unload();
    } finally {
      entry.styleEl?.remove();
    }
  }

  /** Entlädt alle Plugins in umgekehrter Ladereihenfolge, die noch ladenden zuerst. */
  unloadAll(): void {
    for (const id of [...this.loaded.keys(), ...this.loading.keys()].reverse()) this.unload(id);
  }

  getPlugin(id: string): Plugin | undefined {
    return this.loaded.get(id)?.plugin;
  }

  loadedIds(): string[] {
    return [...this.loaded.keys()];
  }

  /** IDs der Plugins, deren `onload()` noch läuft. */
  loadingIds(): string[] {
    return [...this.loading.keys()];
  }

  /** Symbole aus `obsidian`, die Plugins abgefragt haben, die es aber noch nicht gibt. */
  missingSymbols(): string[] {
    return [...this.missing].sort();
  }

  private checkNotLoaded(id: string): void {
    if (this.loaded.has(id)) throw new PluginLoadError(id, t('pluginLoading.alreadyLoaded'));
    if (this.loading.has(id)) throw new PluginLoadError(id, t('pluginLoading.alreadyLoading'));
  }

  private async readManifest(folder: string, dir: string): Promise<PluginManifest> {
    const { vault } = workbenchOf(this.options.app);
    const path = `${dir}/manifest.json`;
    if (!(await vault.stat(path)))
      throw new PluginLoadError(folder, t('pluginLoading.fileMissing', { file: 'manifest.json' }));
    try {
      return { ...parseManifest(await vault.read(path), path), dir };
    } catch (error) {
      throw new PluginLoadError(folder, String(error), { cause: error });
    }
  }

  private evaluate(
    manifest: PluginManifest,
    source: string,
  ): new (app: App, manifest: PluginManifest) => Plugin {
    const require = createPluginRequire({
      pluginId: manifest.id,
      obsidianModule: this.obsidianModule,
      sharedModules: this.options.sharedModules ?? new Map(),
      nativeRequire: this.options.nativeRequire,
    });

    let exports: unknown;
    try {
      exports = evaluateCommonJs(source, require, `plugin:${manifest.id}/main.js`);
    } catch (error) {
      throw new PluginLoadError(
        manifest.id,
        t('pluginLoading.threw', { place: 'main.js', reason: String(error) }),
        { cause: error },
      );
    }

    // esbuild legt den Default-Export unter `default` ab; ältere Bundles exportieren direkt.
    const candidate =
      typeof exports === 'function' ? exports : (exports as { default?: unknown } | null)?.default;
    if (typeof candidate !== 'function' || !(candidate.prototype instanceof Plugin)) {
      throw new PluginLoadError(manifest.id, t('pluginLoading.noPluginClass'));
    }
    return candidate as new (app: App, manifest: PluginManifest) => Plugin;
  }
}
