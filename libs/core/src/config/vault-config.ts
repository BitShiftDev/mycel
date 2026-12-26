import { t } from '@mycel/i18n';
import { Emitter, type Unsubscribe } from '../events/emitter';
import { normalizePath } from '../vault/normalize-path';
import type { VaultAdapter } from '../vault/vault-adapter';
import type { VaultChange } from '../vault/vault-ipc';
import { reservedPropertyType, type PropertyType } from '../properties/property-types';
import { colorThemesFromJson, normalizeHexColor, type ColorTheme } from './color-themes';
import {
  hotkeyBindingToJson,
  mergeHotkeyFiles,
  type HotkeyBinding,
  type HotkeyTable,
} from './hotkeys';

/** Konfigurationsordner, den Obsidian und damit Plugins und Themes erwarten (Bauplan 7). */
export const DEFAULT_CONFIG_DIR = '.obsidian';
/** Eigener Ordner für Zustand und Einstellungen von Mycel (Bauplan 7, „Konfiguration“). */
export const DEFAULT_OWN_CONFIG_DIR = '.mycel';

/** Hell, dunkel oder wie das Betriebssystem. */
export type ThemeMode = 'light' | 'dark' | 'system';

/** Die neue Oberfläche von Mycel oder die bisherige, an Obsidian angelehnte. */
export type AppDesign = 'mycel' | 'classic';

/** Einstellungen der Darstellung (Bauplan 5, P3: Themes, CSS-Snippets). */
export interface AppearanceSettings {
  readonly mode: ThemeMode;
  readonly design: AppDesign;
  /** Ordnername des Themes unter `themes/`; leer für das eingebaute. */
  readonly cssTheme: string;
  /** ID des eigenen Farbthemes ({@link VaultConfig.colorThemes}); leer für keines. */
  readonly colorTheme: string;
  /** Namen der aktiven Snippets aus `snippets/`, ohne `.css`. */
  readonly enabledCssSnippets: readonly string[];
  /** Akzentfarbe als `#rrggbb`; leer für die des Themes. */
  readonly accentColor: string;
  /** Schriftgröße des Notiztexts in Pixeln. */
  readonly baseFontSize: number;
  /** Schriftfamilien als CSS-Liste; leer für die des Themes. */
  readonly interfaceFontFamily: string;
  readonly textFontFamily: string;
  readonly monospaceFontFamily: string;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  mode: 'system',
  // Bestehende Vaults behalten ihr Aussehen, bis der Nutzer umschaltet; neue legt Mycel mit
  // der neuen Oberfläche an (`VaultSession`).
  design: 'classic',
  cssTheme: '',
  colorTheme: '',
  enabledCssSnippets: [],
  accentColor: '',
  baseFontSize: 16,
  interfaceFontFamily: '',
  textFontFamily: '',
  monospaceFontFamily: '',
};

/** Grenzen der Schriftgröße, damit ein Tippfehler in der Datei die Oberfläche nicht zerlegt. */
export const MIN_FONT_SIZE = 10;
export const MAX_FONT_SIZE = 30;

/**
 * Werte von `theme` in `appearance.json`. Das Dateiformat ist Schnittstelle: Plugins lesen es über
 * `vault.getConfig('theme')`, und Obsidian soll den Vault danach weiter öffnen können.
 */
const MODE_TO_JSON: Record<ThemeMode, string> = {
  dark: 'obsidian',
  light: 'moonstone',
  system: 'system',
};

/** Schlüssel in `.mycel/appearance.json`; mit Präfix, weil Obsidians Dateiformat sie nicht kennt. */
const DESIGN_KEY = 'mycelDesign';
const COLOR_THEME_KEY = 'mycelColorTheme';

type JsonObject = Record<string, unknown>;

interface ConfigFiles {
  /** `<configDir>/app.json`: Editor- und Dateieinstellungen, hier nur gelesen. */
  app: JsonObject;
  /** `<configDir>/appearance.json`: Darstellung, wie Obsidian sie gespeichert hat. */
  appearance: JsonObject;
  /** `<ownDir>/appearance.json`: was der Nutzer in Mycel geändert hat; gewinnt. */
  ownAppearance: JsonObject;
  /** `<configDir>/types.json`: Typen der Eigenschaften, wie Obsidian sie gespeichert hat. */
  types: JsonObject;
  /** `<ownDir>/types.json`: in Mycel festgelegte Typen; gewinnen. */
  ownTypes: JsonObject;
  /** `<configDir>/hotkeys.json`: eigene Tastenkürzel, wie Obsidian sie gespeichert hat. */
  hotkeys: JsonObject;
  /** `<ownDir>/hotkeys.json`: in Mycel festgelegte Kürzel; gewinnen. */
  ownHotkeys: JsonObject;
  /** `<ownDir>/color-themes.json`: eigene Farbthemes; Obsidian kennt keine. */
  ownColorThemes: JsonObject;
}

type ConfigFileKey = keyof ConfigFiles;
/** Dateien, die Mycel selbst schreibt, alle im eigenen Ordner. */
type OwnFileKey = 'ownAppearance' | 'ownTypes' | 'ownHotkeys' | 'ownColorThemes';

const FILE_NAMES: Record<ConfigFileKey, readonly [inOwnDir: boolean, name: string]> = {
  app: [false, 'app.json'],
  appearance: [false, 'appearance.json'],
  ownAppearance: [true, 'appearance.json'],
  types: [false, 'types.json'],
  ownTypes: [true, 'types.json'],
  hotkeys: [false, 'hotkeys.json'],
  ownHotkeys: [true, 'hotkeys.json'],
  ownColorThemes: [true, 'color-themes.json'],
};

const EMPTY_FILES: ConfigFiles = {
  app: {},
  appearance: {},
  ownAppearance: {},
  types: {},
  ownTypes: {},
  hotkeys: {},
  ownHotkeys: {},
  ownColorThemes: {},
};

/**
 * Kern-Plugins mit eigener Einstellungsdatei `<id>.json`: Obsidian legt sie in `.obsidian/` an,
 * Mycel schreibt Änderungen nach `.mycel/` (Bauplan 5, P4). Plugins lesen sie über
 * `app.internalPlugins`.
 */
export const CORE_PLUGIN_CONFIG_IDS: readonly string[] = [
  'attachments',
  'calendar',
  'daily-notes',
  'file-explorer',
  'file-recovery',
  'flashcards',
  'graph',
  'note-composer',
  'profile',
  'tasks',
  'templates',
];

/** Einstellungsdateien eines Kern-Plugins. */
interface PluginConfigFiles {
  /** `<configDir>/<id>.json`, wie Obsidian sie gespeichert hat. */
  readonly base: JsonObject;
  /** `<ownDir>/<id>.json`, was der Nutzer in Mycel geändert hat; gewinnt. */
  readonly own: JsonObject;
}

const EMPTY_PLUGIN_FILES: PluginConfigFiles = { base: {}, own: {} };

export interface VaultConfigOptions {
  /** Standard `.obsidian`. */
  readonly configDir?: string;
  /** Standard `.mycel`. */
  readonly ownDir?: string;
  /** Kern-Plugins mit Einstellungsdatei; Standard {@link CORE_PLUGIN_CONFIG_IDS}. */
  readonly pluginIds?: readonly string[];
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function modeFromJson(value: unknown): ThemeMode {
  if (value === MODE_TO_JSON.dark) return 'dark';
  if (value === MODE_TO_JSON.light) return 'light';
  return 'system';
}

function clampFontSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_APPEARANCE.baseFontSize;
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(value)));
}

/** Liest die Darstellung aus den Rohwerten von `appearance.json`. */
export function appearanceFromJson(json: JsonObject): AppearanceSettings {
  const snippets = Array.isArray(json['enabledCssSnippets'])
    ? json['enabledCssSnippets'].filter((name): name is string => typeof name === 'string')
    : [];
  return {
    mode: modeFromJson(json['theme']),
    design: json[DESIGN_KEY] === 'mycel' ? 'mycel' : DEFAULT_APPEARANCE.design,
    cssTheme: stringOr(json['cssTheme'], ''),
    colorTheme: stringOr(json[COLOR_THEME_KEY], ''),
    enabledCssSnippets: [...new Set(snippets)],
    accentColor: normalizeHexColor(json['accentColor']),
    baseFontSize: clampFontSize(json['baseFontSize']),
    interfaceFontFamily: stringOr(json['interfaceFontFamily'], ''),
    textFontFamily: stringOr(json['textFontFamily'], ''),
    monospaceFontFamily: stringOr(json['monospaceFontFamily'], ''),
  };
}

/** Schreibt geänderte Einstellungen im Format von `appearance.json`. */
export function appearanceToJson(patch: Partial<AppearanceSettings>): JsonObject {
  const json: JsonObject = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (key === 'mode') json['theme'] = MODE_TO_JSON[value as ThemeMode];
    else if (key === 'design') json[DESIGN_KEY] = value;
    else if (key === 'colorTheme') json[COLOR_THEME_KEY] = value;
    else if (key === 'enabledCssSnippets') json[key] = [...(value as readonly string[])];
    else if (key === 'accentColor') json[key] = normalizeHexColor(value);
    else if (key === 'baseFontSize') json[key] = clampFontSize(value);
    else json[key] = value;
  }
  return json;
}

/** Liest die Zuordnung `types` aus `types.json`: Eigenschaft → Typ, Namen in Kleinbuchstaben. */
function typesFromJson(json: JsonObject): Map<string, PropertyType> {
  const types = new Map<string, PropertyType>();
  const entries = json['types'];
  if (!isObject(entries)) return types;
  for (const [name, type] of Object.entries(entries)) {
    if (typeof type === 'string' && type !== '') types.set(name.toLowerCase(), type);
  }
  return types;
}

/**
 * Konfiguration eines Vaults: liest `app.json`, `appearance.json`, `types.json`, `hotkeys.json`
 * und die Einstellungen der Kern-Plugins (`daily-notes.json` …) aus `.obsidian/` und legt darüber,
 * was der Nutzer in Mycel geändert hat (gleichnamige Dateien in `.mycel/`).
 *
 * Mycel schreibt nur in den eigenen Ordner, damit Obsidian im selben Vault seine Einstellungen
 * behält (Bauplan 7 und 11, „Paralleler Einsatz“). Änderungen von außen kommen über
 * {@link handleChanges}; Listener erfahren nur von tatsächlich geänderten Werten, und zwar getrennt:
 * {@link on} für Einstellungen und Darstellung, {@link onPropertyTypes} für Eigenschaftstypen,
 * {@link onPluginOptions} für die Einstellungen der Kern-Plugins, {@link onHotkeys} für die
 * eigenen Tastenkürzel.
 */
export class VaultConfig {
  readonly configDir: string;
  readonly ownDir: string;
  private files: ConfigFiles = EMPTY_FILES;
  private readonly changes = new Emitter<void>();
  private readonly typeChanges = new Emitter<void>();
  private readonly pluginChanges = new Emitter<string>();
  private readonly hotkeyChanges = new Emitter<void>();
  private readonly pluginIds: readonly string[];
  private pluginFiles = new Map<string, PluginConfigFiles>();
  /** Eigene Schreibvorgänge nacheinander, damit die Datei immer den letzten Stand hat. */
  private writeQueue: Promise<void> = Promise.resolve();
  /** Laufende eigene Schreibvorgänge je Pfad. */
  private readonly pendingWrites = new Map<string, number>();

  constructor(
    private readonly adapter: VaultAdapter,
    options: VaultConfigOptions = {},
  ) {
    this.configDir = normalizePath(options.configDir ?? DEFAULT_CONFIG_DIR);
    this.ownDir = normalizePath(options.ownDir ?? DEFAULT_OWN_CONFIG_DIR);
    this.pluginIds = [...(options.pluginIds ?? CORE_PLUGIN_CONFIG_IDS)];
  }

  /** Liest alle Dateien; fehlende oder kaputte zählen als leer. */
  async load(): Promise<void> {
    const keys = Object.keys(EMPTY_FILES) as ConfigFileKey[];
    const [contents, plugins] = await Promise.all([
      Promise.all(keys.map((key) => this.readJson(this.pathOf(key)))),
      Promise.all(this.pluginIds.map((id) => this.readPluginFiles(id))),
    ]);
    const files = { ...EMPTY_FILES };
    keys.forEach((key, i) => (files[key] = contents[i] ?? {}));
    this.files = files;
    this.pluginFiles = new Map(
      this.pluginIds.map((id, i) => [id, plugins[i] ?? EMPTY_PLUGIN_FILES]),
    );
  }

  /**
   * Wert wie `vault.getConfig(key)` in der Plugin-API. Bekannte Schlüssel der Darstellung kommen
   * geprüft und mit Voreinstellung (`theme` also auch ohne Datei), alle anderen roh: zuerst die
   * eigene Darstellung, dann `appearance.json`, dann `app.json`.
   */
  get(key: string): unknown {
    const appearance = appearanceToJson(this.appearance);
    if (Object.hasOwn(appearance, key)) return appearance[key];
    for (const file of [this.files.ownAppearance, this.files.appearance, this.files.app]) {
      if (Object.hasOwn(file, key)) return file[key];
    }
    return undefined;
  }

  get appearance(): AppearanceSettings {
    return appearanceFromJson({ ...this.files.appearance, ...this.files.ownAppearance });
  }

  /** Ob der Nutzer für diesen Vault schon zwischen neuer und klassischer Oberfläche gewählt hat. */
  get designDecided(): boolean {
    return Object.hasOwn(this.files.ownAppearance, DESIGN_KEY);
  }

  /** Ändert die Darstellung und schreibt sie nach `.mycel/appearance.json`. */
  updateAppearance(patch: Partial<AppearanceSettings>): Promise<void> {
    const before = JSON.stringify(this.appearance);
    this.files = {
      ...this.files,
      ownAppearance: { ...this.files.ownAppearance, ...appearanceToJson(patch) },
    };
    if (JSON.stringify(this.appearance) !== before) this.changes.emit();
    return this.writeOwn('ownAppearance');
  }

  /** Eigene Farbthemes in der Reihenfolge, in der sie angelegt wurden. */
  get colorThemes(): readonly ColorTheme[] {
    return colorThemesFromJson(this.files.ownColorThemes);
  }

  /** Legt eigene Farbthemes fest und schreibt sie nach `.mycel/color-themes.json`. */
  setColorThemes(themes: readonly ColorTheme[]): Promise<void> {
    const before = JSON.stringify(this.colorThemes);
    this.files = {
      ...this.files,
      ownColorThemes: { ...this.files.ownColorThemes, themes: [...themes] },
    };
    if (JSON.stringify(this.colorThemes) !== before) this.changes.emit();
    return this.writeOwn('ownColorThemes');
  }

  /**
   * Festgelegte Typen der Eigenschaften nach Namen in Kleinbuchstaben: die aus `.mycel/types.json`
   * über denen aus `.obsidian/types.json`. Reservierte Eigenschaften (`tags`, `aliases` …) fehlen,
   * ihr Typ steht fest.
   */
  get propertyTypes(): ReadonlyMap<string, PropertyType> {
    const types = typesFromJson(this.files.types);
    for (const [name, type] of typesFromJson(this.files.ownTypes)) types.set(name, type);
    for (const name of types.keys()) if (reservedPropertyType(name)) types.delete(name);
    return types;
  }

  /**
   * Legt den Typ einer Eigenschaft fest und schreibt ihn nach `.mycel/types.json`; `null` nimmt
   * die eigene Festlegung zurück. Ein Typ aus `.obsidian/types.json` gilt danach wieder, weil
   * Mycel diese Datei nicht ändert.
   */
  setPropertyType(name: string, type: PropertyType | null): Promise<void> {
    if (reservedPropertyType(name)) return Promise.resolve();
    const key = name.toLowerCase();
    const before = this.propertyTypes.get(key);
    const own = Object.fromEntries(typesFromJson(this.files.ownTypes));
    if (type === null) delete own[key];
    else own[key] = type;
    this.files = { ...this.files, ownTypes: { ...this.files.ownTypes, types: own } };
    if (this.propertyTypes.get(key) !== before) this.typeChanges.emit();
    return this.writeOwn('ownTypes');
  }

  /**
   * Eigene Tastenkürzel je Befehl: die aus `.mycel/hotkeys.json` über denen aus
   * `.obsidian/hotkeys.json`. Befehle ohne Eintrag haben ihre Vorgabe; eine leere Liste heißt
   * „kein Kürzel“.
   */
  get hotkeys(): HotkeyTable {
    return mergeHotkeyFiles(this.files.hotkeys, this.files.ownHotkeys);
  }

  /**
   * Legt die eigenen Kürzel eines Befehls fest und schreibt sie nach `.mycel/hotkeys.json`;
   * `null` setzt ihn auf seine Vorgabe zurück. Steht der Befehl in `.obsidian/hotkeys.json`,
   * merkt sich die eigene Datei dafür `null`, weil Mycel Obsidians Datei nicht ändert.
   */
  setHotkeys(id: string, hotkeys: readonly HotkeyBinding[] | null): Promise<void> {
    const before = JSON.stringify([...this.hotkeys]);
    const own = { ...this.files.ownHotkeys };
    if (hotkeys !== null) own[id] = hotkeys.map(hotkeyBindingToJson);
    else if (Object.hasOwn(this.files.hotkeys, id)) own[id] = null;
    else delete own[id];
    this.files = { ...this.files, ownHotkeys: own };
    if (JSON.stringify([...this.hotkeys]) !== before) this.hotkeyChanges.emit();
    return this.writeOwn('ownHotkeys');
  }

  /**
   * Einstellungen eines Kern-Plugins im Format seiner `<id>.json`: die eigenen über denen aus
   * `.obsidian/`, roh und als Kopie. Leer für Kern-Plugins ohne Einstellungsdatei.
   */
  pluginOptions(id: string): Record<string, unknown> {
    const files = this.pluginFiles.get(id) ?? EMPTY_PLUGIN_FILES;
    return { ...files.base, ...files.own };
  }

  /**
   * Ändert Einstellungen eines Kern-Plugins und schreibt sie nach `.mycel/<id>.json`; ein Wert
   * `undefined` nimmt die eigene Festlegung zurück.
   */
  updatePluginOptions(id: string, patch: Record<string, unknown>): Promise<void> {
    if (!this.pluginIds.includes(id)) {
      return Promise.reject(new Error(t('internalErrors.noSettingsFile', { id })));
    }
    const files = this.pluginFiles.get(id) ?? EMPTY_PLUGIN_FILES;
    const before = JSON.stringify(this.pluginOptions(id));
    const own = { ...files.own };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete own[key];
      else own[key] = value;
    }
    this.pluginFiles.set(id, { ...files, own });
    if (JSON.stringify(this.pluginOptions(id)) !== before) this.pluginChanges.emit(id);
    return this.writeJson(this.pluginPath(id, true), own);
  }

  /** Ob eine Änderung auf der Festplatte eine der Konfigurationsdateien betrifft. */
  affects(path: string): boolean {
    const normalized = normalizePath(path);
    return this.keyOf(normalized) !== null || this.pluginFileOf(normalized) !== null;
  }

  /**
   * Liest betroffene Dateien neu, etwa wenn Obsidian im selben Vault die Darstellung ändert.
   * Liefert, ob sich ein Wert geändert hat.
   */
  async handleChanges(changes: readonly VaultChange[]): Promise<boolean> {
    const paths = new Set(changes.map((change) => normalizePath(change.path)));
    // Solange eigene Schreibvorgänge laufen, ist der Speicher neuer als die Datei.
    for (const path of paths) if ((this.pendingWrites.get(path) ?? 0) > 0) paths.delete(path);
    const keys = new Set([...paths].flatMap((path) => this.keyOf(path) ?? []));
    const pluginsChanged = await this.reloadPluginFiles(paths);
    if (keys.size === 0) return pluginsChanged;
    const atStart = this.files;
    const read = new Map<ConfigFileKey, JsonObject>();
    for (const key of keys) read.set(key, await this.readJson(this.pathOf(key)));
    const before = this.files;
    const next = { ...before };
    // Was der Nutzer während des Lesens geändert hat, ist neuer als die Datei.
    for (const [key, json] of read) if (before[key] === atStart[key]) next[key] = json;
    const settingsChanged = (
      ['app', 'appearance', 'ownAppearance', 'ownColorThemes'] as const
    ).some((key) => JSON.stringify(next[key]) !== JSON.stringify(before[key]));
    const typesBefore = JSON.stringify([...this.propertyTypes]);
    const hotkeysBefore = JSON.stringify([...this.hotkeys]);
    this.files = next;
    const typesChanged = JSON.stringify([...this.propertyTypes]) !== typesBefore;
    const hotkeysChanged = JSON.stringify([...this.hotkeys]) !== hotkeysBefore;
    if (settingsChanged) this.changes.emit();
    if (typesChanged) this.typeChanges.emit();
    if (hotkeysChanged) this.hotkeyChanges.emit();
    return settingsChanged || typesChanged || hotkeysChanged || pluginsChanged;
  }

  /** Meldet geänderte Einstellungen und Darstellung, egal ob aus Mycel oder von außen. */
  on(listener: () => void): Unsubscribe {
    return this.changes.on(listener);
  }

  /** Meldet geänderte Typen der Eigenschaften, egal ob aus Mycel oder von außen. */
  onPropertyTypes(listener: () => void): Unsubscribe {
    return this.typeChanges.on(listener);
  }

  /** Meldet geänderte eigene Tastenkürzel, egal ob aus Mycel oder von außen. */
  onHotkeys(listener: () => void): Unsubscribe {
    return this.hotkeyChanges.on(listener);
  }

  /** Meldet die ID eines Kern-Plugins, dessen Einstellungen sich geändert haben. */
  onPluginOptions(listener: (id: string) => void): Unsubscribe {
    return this.pluginChanges.on(listener);
  }

  private writeOwn(key: OwnFileKey): Promise<void> {
    return this.writeJson(this.pathOf(key), this.files[key]);
  }

  private writeJson(path: string, value: JsonObject): Promise<void> {
    const json = `${JSON.stringify(value, null, 2)}\n`;
    this.pendingWrites.set(path, (this.pendingWrites.get(path) ?? 0) + 1);
    const write = this.writeQueue.then(() => this.adapter.write(path, json));
    this.writeQueue = write
      .catch(() => undefined)
      .finally(() => {
        const pending = (this.pendingWrites.get(path) ?? 1) - 1;
        if (pending > 0) this.pendingWrites.set(path, pending);
        else this.pendingWrites.delete(path);
      });
    return write;
  }

  /** Liest geänderte Einstellungsdateien der Kern-Plugins neu und meldet geänderte Werte. */
  private async reloadPluginFiles(paths: ReadonlySet<string>): Promise<boolean> {
    const affected = new Map<string, Set<'base' | 'own'>>();
    for (const path of paths) {
      const hit = this.pluginFileOf(path);
      if (!hit) continue;
      const [id, own] = hit;
      const kinds = affected.get(id) ?? new Set();
      kinds.add(own ? 'own' : 'base');
      affected.set(id, kinds);
    }
    let changed = false;
    for (const [id, kinds] of affected) {
      const atStart = this.pluginFiles.get(id) ?? EMPTY_PLUGIN_FILES;
      const read = new Map<'base' | 'own', JsonObject>();
      for (const kind of kinds)
        read.set(kind, await this.readJson(this.pluginPath(id, kind === 'own')));
      const before = JSON.stringify(this.pluginOptions(id));
      const files = { ...(this.pluginFiles.get(id) ?? EMPTY_PLUGIN_FILES) };
      for (const [kind, json] of read) if (files[kind] === atStart[kind]) files[kind] = json;
      this.pluginFiles.set(id, files);
      if (JSON.stringify(this.pluginOptions(id)) !== before) {
        changed = true;
        this.pluginChanges.emit(id);
      }
    }
    return changed;
  }

  private async readPluginFiles(id: string): Promise<PluginConfigFiles> {
    const [base, own] = await Promise.all([
      this.readJson(this.pluginPath(id, false)),
      this.readJson(this.pluginPath(id, true)),
    ]);
    return { base, own };
  }

  private pluginPath(id: string, own: boolean): string {
    return `${own ? this.ownDir : this.configDir}/${id}.json`;
  }

  private pluginFileOf(path: string): readonly [id: string, own: boolean] | null {
    for (const id of this.pluginIds) {
      if (this.pluginPath(id, false) === path) return [id, false];
      if (this.pluginPath(id, true) === path) return [id, true];
    }
    return null;
  }

  private pathOf(key: ConfigFileKey): string {
    const [inOwnDir, name] = FILE_NAMES[key];
    return `${inOwnDir ? this.ownDir : this.configDir}/${name}`;
  }

  private keyOf(path: string): ConfigFileKey | null {
    const keys = Object.keys(this.files) as ConfigFileKey[];
    return keys.find((key) => this.pathOf(key) === path) ?? null;
  }

  private async readJson(path: string): Promise<JsonObject> {
    try {
      if ((await this.adapter.stat(path))?.type !== 'file') return {};
      const json: unknown = JSON.parse(await this.adapter.read(path));
      if (isObject(json)) return json;
      console.warn(`${path} wird ignoriert: kein JSON-Objekt.`);
    } catch (error) {
      console.warn(`${path} wird ignoriert:`, error instanceof Error ? error.message : error);
    }
    return {};
  }
}
