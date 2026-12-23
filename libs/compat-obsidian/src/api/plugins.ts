import { t } from '@mycel/i18n';
import {
  dailyNoteSettingsFromJson,
  fileRecoverySettingsFromJson,
  graphOptionsFromJson,
  noteComposerSettingsFromJson,
  templatesSettingsFromJson,
  type SavedWorkspacesAccess,
} from '@mycel/api-v2';
import type { App } from './app';
import { AppMap } from './app-context';
import { BookmarksInstance, type BookmarksSource } from './bookmarks-instance';
import { Events } from './events';
import { notSupported } from './not-supported';
import { QuickSwitcherModal } from '../ui/quick-switcher-modal';
import type { Plugin, PluginManifest } from './plugin';
import type { GraphViews } from '../workspace/graph-internals';

/**
 * Was `app.plugins` über die Community-Plugins wissen muss. `CommunityPlugins` meldet sich damit
 * an; ohne Anmeldung (etwa in Tests) sieht `app.plugins` keine Plugins.
 */
export interface CommunityPluginSource {
  /** Eingeschränkter Modus: Plugins laufen nicht (Bauplan 6.4). */
  readonly restricted: boolean;
  /** Manifeste aller installierten Plugins. */
  manifests(): PluginManifest[];
  enabledIds(): readonly string[];
  loadedIds(): string[];
  getPlugin(id: string): Plugin | undefined;
  setEnabled(id: string, enabled: boolean): Promise<void>;
  refresh(): Promise<void>;
  /** Meldet jede Änderung an Installation, Aktivierung oder Ladezustand. */
  onChange?(listener: () => void): unknown;
}

const sources = new AppMap<CommunityPluginSource>();

/** Verbindet `app.plugins` mit der Verwaltung der Community-Plugins; nicht Teil der Plugin-API. */
export function attachCommunityPlugins(app: App, source: CommunityPluginSource): void {
  sources.set(app, source);
  // Plugins hören mit `app.plugins.on('changed', …)` auf jede Änderung, etwa um Fähigkeiten
  // anderer Plugins neu zu lesen; im Smoke-Test scheiterten 46 Plugins beim Laden daran.
  source.onChange?.(() => app.plugins.trigger('changed'));
}

const EMPTY_SOURCE: CommunityPluginSource = {
  restricted: true,
  manifests: () => [],
  enabledIds: () => [],
  loadedIds: () => [],
  getPlugin: () => undefined,
  setEnabled: () => Promise.resolve(),
  refresh: () => Promise.resolve(),
};

/**
 * Inoffiziell, aber von vielen Plugins genutzt (Bauplan 6.2, Stufe 3; im Korpus 41 von 100):
 * `app.plugins` mit den geladenen Plugins, ihren Manifesten und den aktivierten IDs. Die Form
 * folgt den offenen Typen von obsidian-typings und den Quelltexten der Plugins, die sie nutzen.
 *
 * Aktivieren und Deaktivieren schreibt in Mycel immer `community-plugins.json`; die Varianten
 * „…AndSave“ und ohne verhalten sich deshalb gleich.
 */
export class Plugins extends Events {
  readonly #app: App;

  constructor(app: App) {
    super();
    this.#app = app;
  }

  /** Rückverweis wie an den übrigen Objekten der App; Plugins lesen ihn in eingewickelten Methoden. */
  get app(): App {
    return this.#app;
  }

  get #source(): CommunityPluginSource {
    return sources.get(this.#app) ?? EMPTY_SOURCE;
  }

  /** Geladene Plugins nach ID. */
  get plugins(): Record<string, Plugin> {
    const source = this.#source;
    const result: Record<string, Plugin> = {};
    for (const id of source.loadedIds()) {
      const plugin = source.getPlugin(id);
      if (plugin) result[id] = plugin;
    }
    return result;
  }

  /** Manifeste aller installierten Plugins nach ID. */
  get manifests(): Record<string, PluginManifest> {
    return Object.fromEntries(this.#source.manifests().map((manifest) => [manifest.id, manifest]));
  }

  /** IDs aus `community-plugins.json`. */
  get enabledPlugins(): Set<string> {
    return new Set(this.#source.enabledIds());
  }

  getPlugin(id: string): Plugin | null {
    return this.#source.getPlugin(id) ?? null;
  }

  /** Ob Community-Plugins laufen dürfen, also der eingeschränkte Modus aus ist. */
  isEnabled(): boolean {
    return !this.#source.restricted;
  }

  async enablePlugin(id: string): Promise<boolean> {
    await this.#source.setEnabled(id, true);
    return this.#source.getPlugin(id) !== undefined;
  }

  enablePluginAndSave(id: string): Promise<boolean> {
    return this.enablePlugin(id);
  }

  disablePlugin(id: string): Promise<void> {
    return this.#source.setEnabled(id, false);
  }

  disablePluginAndSave(id: string): Promise<void> {
    return this.disablePlugin(id);
  }

  /** Ordner aller Community-Plugins im Vault (Chronos legt dort seinen Zwischenspeicher ab). */
  getPluginFolder(): string {
    return `${this.#app.vault.configDir}/plugins`;
  }

  loadManifests(): Promise<void> {
    return this.#source.refresh();
  }
}

/** Ein eingebautes Plugin, wie `app.internalPlugins` es beschreibt. */
export interface InternalPluginInstance {
  readonly id: string;
  readonly name: string;
  /**
   * Einstellungen des eingebauten Plugins im Format seiner `<id>.json`, mit Voreinstellungen und
   * bei jedem Zugriff aktuell; leer bei Kern-Plugins ohne Einstellungen in Mycel.
   */
  readonly options: Record<string, unknown>;
  /** Nur bei `global-search`. */
  openGlobalSearch?(query: string): void;
}

/** Liest die rohen Einstellungen eines Kern-Plugins, in der App aus `VaultConfig`. */
export type InternalPluginOptionsSource = (id: string) => Record<string, unknown>;

type OptionParser = (json: Record<string, unknown>) => object;

/** Nur was in der Datei steht, geprüft wie von Mycel selbst gelesen. */
function onlyStored(parse: OptionParser): OptionParser {
  return (json) => {
    const parsed = parse(json) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(json).map(([key, value]) => [key, key in parsed ? parsed[key] : value]),
    );
  };
}

/**
 * Die Einstellungen der Kern-Plugins, wie Plugins sie lesen. Bei den täglichen Notizen fehlen
 * Voreinstellungen: Plugins ergänzen sie selbst und halten gesetzte Werte für eine eigene
 * Einrichtung des Nutzers; Periodic Notes übernimmt sie dann und scheiterte daran.
 */
const OPTION_PARSERS: Readonly<Record<string, OptionParser>> = {
  'daily-notes': onlyStored(dailyNoteSettingsFromJson),
  'file-recovery': fileRecoverySettingsFromJson,
  graph: graphOptionsFromJson,
  'note-composer': noteComposerSettingsFromJson,
  templates: templatesSettingsFromJson,
};

export interface InternalPluginWrapper {
  readonly enabled: boolean;
  readonly instance: InternalPluginInstance;
  readonly _loaded: boolean;
  /**
   * Ein- und Ausschalten eines Kern-Plugins aus einem Plugin heraus bleibt ohne Wirkung: Was in
   * Mycel läuft, entscheidet der Nutzer. Plugins rufen es auch nur, um eigene Eingriffe
   * wirksam zu machen (Leaflet bei der Seitenvorschau).
   */
  enable(): Promise<void>;
  disable(): Promise<void>;
  load(): Promise<void>;
  /** Nur bei Canvas und Graph, siehe `createEmbeddedCanvas` und `createGraphViews`. */
  readonly views?: Partial<CanvasViews & GraphViews>;
}

/** Die Fabriken der Ansichten, die das Canvas bei Obsidian anmeldet. */
export interface CanvasViews {
  canvas(leaf: unknown): unknown;
}

/**
 * Die Kern-Plugins unter ihren IDs (Bauplan 5, Tabelle), mit dem Hinweis, ob Mycel ein Gegenstück
 * hat. Plugins erwarten, dass jedes Kern-Plugin als Hülle existiert, nur eben aus: Metadata Menu
 * liest `getPluginById(…).instance` ohne Prüfung auf `null`.
 */
const INTERNAL_PLUGINS: readonly (readonly [id: string, name: string, enabled: boolean])[] = [
  ['audio-recorder', t('corePlugins.audioRecorder'), false],
  ['backlink', t('corePlugins.backlinks'), true],
  ['bases', t('corePlugins.bases'), true],
  ['bookmarks', t('corePlugins.bookmarks'), true],
  ['canvas', t('corePlugins.canvas'), true],
  ['command-palette', t('corePlugins.commandPalette'), true],
  ['daily-notes', t('corePlugins.dailyNotes'), true],
  ['editor-status', t('corePlugins.editorStatus'), false],
  ['file-explorer', t('corePlugins.fileExplorer'), true],
  ['file-recovery', t('corePlugins.fileRecovery'), true],
  ['footnotes', t('corePlugins.footnotes'), true],
  ['global-search', t('corePlugins.search'), true],
  ['graph', t('corePlugins.graph'), true],
  ['markdown-importer', t('corePlugins.markdownImporter'), false],
  ['note-composer', t('corePlugins.noteComposer'), true],
  ['outgoing-link', t('corePlugins.outgoingLinks'), true],
  ['outline', t('corePlugins.outline'), true],
  ['page-preview', t('corePlugins.pagePreview'), true],
  ['properties', t('corePlugins.properties'), true],
  ['publish', t('corePlugins.publish'), false],
  ['random-note', t('corePlugins.randomNote'), false],
  ['slash-command', t('corePlugins.slashCommands'), true],
  ['slides', t('corePlugins.slides'), false],
  ['switcher', t('corePlugins.quickSwitcher'), true],
  ['sync', t('corePlugins.sync'), false],
  ['tag-pane', t('corePlugins.tags'), true],
  ['templates', t('corePlugins.templates'), true],
  ['webviewer', t('corePlugins.webViewer'), false],
  ['word-count', t('corePlugins.wordCount'), true],
  ['workspaces', t('corePlugins.workspaces'), true],
  ['zk-prefixer', t('corePlugins.zettelkastenPrefixer'), false],
];

/** Eine Instanz mit Ereignissen: Plugins hören auch auf Kern-Plugins, die nie eines melden. */
class CorePluginInstance extends Events implements InternalPluginInstance {
  /** Nur beim Sync: leer, also läuft nichts. Smart Connections liest den Text ungeprüft. */
  declare readonly syncStatus?: string;
  /** Nur beim Sync: leer, weil Mycel das Gerät nicht benennt (Day Planner OG). */
  declare readonly deviceName?: string;
  declare readonly getDefaultDeviceName?: () => string;
  /** Die Hülle aus `app.internalPlugins.plugins`; Workspaces Plus liest `plugin._loaded`. */
  declare plugin?: InternalPluginWrapper;
  readonly #options: () => Record<string, unknown>;

  constructor(
    readonly id: string,
    readonly name: string,
    options: () => Record<string, unknown>,
  ) {
    super();
    this.#options = options;
    if (id === 'sync') {
      Object.defineProperties(this, {
        syncStatus: { value: '' },
        syncing: { value: false },
        deviceName: { value: '' },
        getDefaultDeviceName: { value: () => 'Mycel' },
      });
    }
  }

  get options(): Record<string, unknown> {
    return this.#options();
  }
}

function unusedBasesView(name: string, icon: string) {
  return { name, icon, factory: (): null => null };
}

/**
 * Bases mit der Liste der eingebauten Ansichten, in die Plugins eingreifen (Pretty Properties und
 * Advanced Canvas wickeln deren `factory` ein). Mycel zeichnet Bases selbst und ruft die Fabriken
 * nie auf; solche Eingriffe bleiben ohne Wirkung.
 */
class BasesInstance extends CorePluginInstance {
  readonly registrations = {
    table: unusedBasesView(t('corePlugins.tableView'), 'table'),
    cards: unusedBasesView(t('corePlugins.cardsView'), 'layout-grid'),
    list: unusedBasesView(t('corePlugins.listView'), 'list'),
  };
}

/** Der Schnellwechsler mit der Klasse seines Dialogs, siehe {@link QuickSwitcherModal}. */
class SwitcherInstance extends CorePluginInstance {
  readonly QuickSwitcherModal = QuickSwitcherModal;
}

/**
 * Die Seitenvorschau mit den beiden Methoden, die Hover Editor an der Klasse einwickelt. Mycels
 * Vorschau hängt an `workbench.hoverLinks`; die Methoden hier tun nichts.
 */
class PagePreviewInstance extends CorePluginInstance {
  /** Je Quelle, ob sie die Zusatztaste braucht; Mycel fragt es nicht ab (Quiet Outline). */
  readonly overrides: Record<string, boolean> = {};

  onHoverLink(_event: unknown, ..._rest: unknown[]): void {}

  onLinkHover(..._args: unknown[]): void {}
}

/** Der Dateibaum zeigt Einträge, etwa auf Wunsch eines Plugins. */
class FileExplorerInstance extends CorePluginInstance {
  readonly #reveal: (path: string) => unknown;

  constructor(name: string, reveal: (path: string) => unknown) {
    super('file-explorer', name, () => ({}));
    this.#reveal = reveal;
  }

  revealInFolder(file: { readonly path: string }): void {
    this.#reveal(file.path);
  }
}

/** Die Suche öffnet sich mit einer Abfrage, etwa für einen Klick auf einen Tag. */
class GlobalSearchInstance extends CorePluginInstance {
  readonly #open: (query: string) => unknown;

  constructor(name: string, open: (query: string) => unknown) {
    super('global-search', name, () => ({}));
    this.#open = open;
  }

  openGlobalSearch(query: string): void {
    this.#open(query);
  }
}

/** „Veröffentlichen“ gibt es in Mycel nicht; Excalidraw fragt trotzdem, was veröffentlicht ist. */
class PublishInstance extends CorePluginInstance {
  async apiList(): Promise<{ files: { path: string }[] }> {
    return { files: [] };
  }
}

/** Die Audioaufnahme fehlt in Mycel; wer sie auslöst, bekommt einen Fehler in Klartext. */
class AudioRecorderInstance extends CorePluginInstance {
  readonly recording = false;

  startRecording(): never {
    return notSupported(t('pluginErrors.audioRecording'));
  }

  stopRecording(): void {}

  saveRecording(): never {
    return notSupported(t('pluginErrors.audioRecording'));
  }
}

/**
 * Die Arbeitsbereiche mit den Aktionen des internen Plugins (Homepage, Note Toolbar, Advanced URI).
 * `workspaces` ist bei jedem Zugriff eine Kopie: Name auf gespeichertes Layout.
 */
class WorkspacesInstance extends CorePluginInstance {
  readonly #access: () => SavedWorkspacesAccess | null;

  constructor(name: string, access: () => SavedWorkspacesAccess | null) {
    super('workspaces', name, () => ({}));
    this.#access = access;
  }

  get workspaces(): Record<string, unknown> {
    const entries = this.#access()?.store.list() ?? [];
    return Object.fromEntries(entries.map(({ name, layout }) => [name, layout]));
  }

  get activeWorkspace(): string {
    return this.#access()?.store.activeName ?? '';
  }

  setActiveWorkspace(name: string): void {
    this.#access()?.store.setActive(name);
  }

  saveWorkspace(name: string): void {
    this.#access()?.save(name);
  }

  loadWorkspace(name: string): void {
    this.#access()?.load(name);
  }

  deleteWorkspace(name: string): void {
    this.#access()?.remove(name);
  }
}

/** Weitere Quellen für Kern-Plugins mit eigener Instanz. */
export interface InternalPluginSources {
  readonly bookmarks?: BookmarksSource;
  readonly revealFile?: (path: string) => unknown;
  readonly openSearch?: (query: string) => unknown;
  readonly savedWorkspaces?: () => SavedWorkspacesAccess | null;
  readonly canvasViews?: CanvasViews;
  readonly graphViews?: GraphViews;
}

/** Kern-Plugins, deren Instanz mehr kann als Name und Einstellungen. */
const INSTANCE_CLASSES: Readonly<Record<string, typeof CorePluginInstance>> = {
  'audio-recorder': AudioRecorderInstance,
  bases: BasesInstance,
  'page-preview': PagePreviewInstance,
  publish: PublishInstance,
  switcher: SwitcherInstance,
};

function createInstance(
  id: string,
  name: string,
  source: InternalPluginOptionsSource,
  sources: InternalPluginSources,
): InternalPluginInstance {
  if (id === 'bookmarks') return new BookmarksInstance(name, sources.bookmarks ?? (() => null));
  if (id === 'file-explorer') {
    return new FileExplorerInstance(name, sources.revealFile ?? (() => undefined));
  }
  if (id === 'global-search') {
    return new GlobalSearchInstance(name, sources.openSearch ?? (() => undefined));
  }
  if (id === 'workspaces') {
    return new WorkspacesInstance(name, sources.savedWorkspaces ?? (() => null));
  }
  const parse = OPTION_PARSERS[id];
  const Instance = INSTANCE_CLASSES[id] ?? CorePluginInstance;
  return new Instance(id, name, () => (parse ? { ...parse(source(id)) } : {}));
}

const ignore = (): Promise<void> => Promise.resolve();

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3; im Korpus 29 von 100): `app.internalPlugins`. Plugins fragen
 * damit vor allem, ob ein Kern-Plugin aktiv ist und welche Einstellungen es hat. Kern-Plugins ohne
 * Gegenstück in Mycel sind aus; unbekannte IDs liefern `null`. Die Instanzen tragen `id`,
 * `name` und `options` (für `daily-notes` und `templates` aus deren Einstellungsdateien); die
 * Lesezeichen zusätzlich ihre Einträge ({@link BookmarksInstance}), der Dateibaum
 * `revealInFolder`. Methoden der übrigen Kern-Plugins fehlen noch.
 */
export class InternalPlugins extends Events {
  readonly plugins: Record<string, InternalPluginWrapper>;
  /**
   * Inoffiziell (Stufe 3): welche Kern-Plugins an sind, wie `core-plugins.json` (make.md fragt so
   * nach `sync`). Mycel schreibt die Datei nicht; die Tabelle gibt den festen Stand wieder.
   */
  readonly config: Record<string, boolean>;

  constructor(
    options: InternalPluginOptionsSource = () => ({}),
    sources: InternalPluginSources = {},
  ) {
    // Ereignisse (`change`) meldet Mycel nie, weil Plugins Kern-Plugins nicht schalten können;
    // anmelden müssen sie sich trotzdem können (Advanced Word Count, Better Embedded Canvas).
    super();
    this.config = Object.fromEntries(INTERNAL_PLUGINS.map(([id, , enabled]) => [id, enabled]));
    this.plugins = Object.fromEntries(
      INTERNAL_PLUGINS.map(([id, name, enabled]) => [
        id,
        {
          enabled,
          _loaded: enabled,
          instance: createInstance(id, name, options, sources),
          enable: ignore,
          disable: ignore,
          load: ignore,
          ...(id === 'canvas' && sources.canvasViews ? { views: sources.canvasViews } : {}),
          ...(id === 'graph' && sources.graphViews ? { views: sources.graphViews } : {}),
        },
      ]),
    );
    for (const wrapper of Object.values(this.plugins)) {
      // Nicht aufzählbar: Plugins kopieren oder speichern Instanzen, und der Verweis ist zyklisch.
      Object.defineProperty(wrapper.instance, 'plugin', { value: wrapper, configurable: true });
    }
  }

  getPluginById(id: string): InternalPluginWrapper | null {
    return this.plugins[id] ?? null;
  }

  getEnabledPluginById(id: string): InternalPluginInstance | null {
    const wrapper = this.getPluginById(id);
    return wrapper?.enabled ? wrapper.instance : null;
  }

  getEnabledPlugins(): InternalPluginInstance[] {
    return Object.values(this.plugins)
      .filter((wrapper) => wrapper.enabled)
      .map((wrapper) => wrapper.instance);
  }
}
