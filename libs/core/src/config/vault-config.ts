import { Emitter, type Unsubscribe } from '../events/emitter';
import { normalizePath } from '../vault/normalize-path';
import type { VaultAdapter } from '../vault/vault-adapter';
import type { VaultChange } from '../vault/vault-ipc';

/** Konfigurationsordner, den Obsidian und damit Plugins und Themes erwarten (Bauplan 7). */
export const DEFAULT_CONFIG_DIR = '.obsidian';
/** Eigener Ordner für Zustand und Einstellungen von Mycel (Bauplan 7, „Konfiguration“). */
export const DEFAULT_OWN_CONFIG_DIR = '.mycel';

/** Hell, dunkel oder wie das Betriebssystem. */
export type ThemeMode = 'light' | 'dark' | 'system';

/** Einstellungen der Darstellung (Bauplan 5, P3: Themes, CSS-Snippets). */
export interface AppearanceSettings {
  readonly mode: ThemeMode;
  /** Ordnername des Themes unter `themes/`; leer für das eingebaute. */
  readonly cssTheme: string;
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
  cssTheme: '',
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

type JsonObject = Record<string, unknown>;

interface ConfigFiles {
  /** `<configDir>/app.json`: Editor- und Dateieinstellungen, hier nur gelesen. */
  app: JsonObject;
  /** `<configDir>/appearance.json`: Darstellung, wie Obsidian sie gespeichert hat. */
  appearance: JsonObject;
  /** `<ownDir>/appearance.json`: was der Nutzer in Mycel geändert hat; gewinnt. */
  ownAppearance: JsonObject;
}

type ConfigFileKey = keyof ConfigFiles;

export interface VaultConfigOptions {
  /** Standard `.obsidian`. */
  readonly configDir?: string;
  /** Standard `.mycel`. */
  readonly ownDir?: string;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringOr(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

/** `#rgb` oder `#rrggbb`, sonst leer: Ein kaputter Wert soll das Theme nicht überschreiben. */
function normalizeHexColor(value: unknown): string {
  if (typeof value !== 'string') return '';
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match?.[1]) return '';
  const digits = match[1].length === 3 ? [...match[1]].map((c) => c + c).join('') : match[1];
  return `#${digits.toLowerCase()}`;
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
    cssTheme: stringOr(json['cssTheme'], ''),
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
    else if (key === 'enabledCssSnippets') json[key] = [...(value as readonly string[])];
    else if (key === 'accentColor') json[key] = normalizeHexColor(value);
    else if (key === 'baseFontSize') json[key] = clampFontSize(value);
    else json[key] = value;
  }
  return json;
}

/**
 * Konfiguration eines Vaults: liest `app.json` und `appearance.json` aus `.obsidian/` und legt
 * darüber, was der Nutzer in Mycel geändert hat (`.mycel/appearance.json`).
 *
 * Mycel schreibt die Darstellung nur in den eigenen Ordner, damit Obsidian im selben Vault seine
 * Einstellungen behält (Bauplan 7 und 11, „Paralleler Einsatz“). Änderungen von außen kommen über
 * {@link handleChanges}; Listener erfahren nur von tatsächlich geänderten Werten.
 */
export class VaultConfig {
  readonly configDir: string;
  readonly ownDir: string;
  private files: ConfigFiles = { app: {}, appearance: {}, ownAppearance: {} };
  private readonly changes = new Emitter<void>();
  /** Eigene Schreibvorgänge nacheinander, damit die Datei immer den letzten Stand hat. */
  private writeQueue: Promise<void> = Promise.resolve();
  private pendingWrites = 0;

  constructor(
    private readonly adapter: VaultAdapter,
    options: VaultConfigOptions = {},
  ) {
    this.configDir = normalizePath(options.configDir ?? DEFAULT_CONFIG_DIR);
    this.ownDir = normalizePath(options.ownDir ?? DEFAULT_OWN_CONFIG_DIR);
  }

  /** Liest alle Dateien; fehlende oder kaputte zählen als leer. */
  async load(): Promise<void> {
    const [app, appearance, ownAppearance] = await Promise.all([
      this.readFile('app'),
      this.readFile('appearance'),
      this.readFile('ownAppearance'),
    ]);
    this.files = { app, appearance, ownAppearance };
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

  /** Ändert die Darstellung und schreibt sie nach `.mycel/appearance.json`. */
  updateAppearance(patch: Partial<AppearanceSettings>): Promise<void> {
    const before = JSON.stringify(this.appearance);
    this.files = {
      ...this.files,
      ownAppearance: { ...this.files.ownAppearance, ...appearanceToJson(patch) },
    };
    if (JSON.stringify(this.appearance) !== before) this.changes.emit();
    const json = `${JSON.stringify(this.files.ownAppearance, null, 2)}\n`;
    this.pendingWrites++;
    const write = this.writeQueue.then(() =>
      this.adapter.write(this.pathOf('ownAppearance'), json),
    );
    this.writeQueue = write
      .catch(() => undefined)
      .finally(() => {
        this.pendingWrites--;
      });
    return write;
  }

  /** Ob eine Änderung auf der Festplatte eine der Konfigurationsdateien betrifft. */
  affects(path: string): boolean {
    return this.keyOf(normalizePath(path)) !== null;
  }

  /**
   * Liest betroffene Dateien neu, etwa wenn Obsidian im selben Vault die Darstellung ändert.
   * Liefert, ob sich ein Wert geändert hat.
   */
  async handleChanges(changes: readonly VaultChange[]): Promise<boolean> {
    const keys = new Set(changes.flatMap((change) => this.keyOf(normalizePath(change.path)) ?? []));
    // Solange eigene Schreibvorgänge laufen, ist der Speicher neuer als die Datei.
    if (this.pendingWrites > 0) keys.delete('ownAppearance');
    if (keys.size === 0) return false;
    const before = JSON.stringify(this.files);
    const next = { ...this.files };
    for (const key of keys) next[key] = await this.readFile(key);
    if (JSON.stringify(next) === before) return false;
    this.files = next;
    this.changes.emit();
    return true;
  }

  /** Meldet geänderte Werte, egal ob aus Mycel oder von außen. */
  on(listener: () => void): Unsubscribe {
    return this.changes.on(listener);
  }

  private pathOf(key: ConfigFileKey): string {
    if (key === 'app') return `${this.configDir}/app.json`;
    if (key === 'appearance') return `${this.configDir}/appearance.json`;
    return `${this.ownDir}/appearance.json`;
  }

  private keyOf(path: string): ConfigFileKey | null {
    const keys = Object.keys(this.files) as ConfigFileKey[];
    return keys.find((key) => this.pathOf(key) === path) ?? null;
  }

  private async readFile(key: ConfigFileKey): Promise<JsonObject> {
    const path = this.pathOf(key);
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
