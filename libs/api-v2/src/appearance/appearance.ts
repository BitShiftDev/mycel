import { t } from '@mycel/i18n';
import {
  deviceKind,
  Emitter,
  listSnippets,
  listThemes,
  normalizePath,
  snippetPath,
  snippetsFolder,
  themeCssPath,
  themesFolder,
  type AppDesign,
  type AppearanceSettings,
  type ColorTheme,
  type ThemeInfo,
  type ThemeMode,
  type VaultAdapter,
  type VaultChange,
  type VaultConfig,
} from '@mycel/core';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import { hexToHsl, hslToHex, needsLightText } from './accent-color';
import { PRESET_THEMES } from './preset-themes';
import { colorThemeCss, hasLightNavigation } from './color-theme-css';
import {
  forgetLook,
  releaseRememberedLook,
  rememberLook,
  showLook,
  showsRememberedLook,
} from './remembered-look';

/** Schriftfamilien, die der Nutzer überschreiben kann. */
export type FontKind = 'interface' | 'text' | 'monospace';

const FONT_SETTING: Record<FontKind, keyof AppearanceSettings> = {
  interface: 'interfaceFontFamily',
  text: 'textFontFamily',
  monospace: 'monospaceFontFamily',
};

/** Attribut an den eigenen `<style>`-Elementen; Plugin-Styles kommen davor. */
export const APPEARANCE_STYLE_ATTRIBUTE = 'data-mycel-css';

/** Am `body`, solange Farben und Schriften der neuen Oberfläche gelten (theme/waldboden.css). */
export const DESIGN_CLASS = 'mycel-design';
/** Am `body`, wenn die eigene Akzentfarbe so dunkel ist, dass Schrift darauf hell sein muss. */
export const DARK_ACCENT_CLASS = 'mycel-accent-dark';
/** Am `body`, wenn ein eigenes Farbtheme die sonst dunkle Navigation hell färbt. */
export const LIGHT_NAV_CLASS = 'mycel-nav-light';

/** Variablen, die die Darstellung am `body` setzt. */
const BODY_PROPERTIES = [
  '--accent-h',
  '--accent-s',
  '--accent-l',
  '--font-text-size',
  ...Object.keys(FONT_SETTING).map((kind) => `--font-${kind}-override`),
];

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Nimmt heraus, was die Darstellung ohne Vault nicht selbst setzt. */
function clearBody({ classList, style }: HTMLElement): void {
  classList.remove(DARK_ACCENT_CLASS, LIGHT_NAV_CLASS);
  for (const name of BODY_PROPERTIES) style.removeProperty(name);
}

/** Die Darstellung, die gerade über ein Dokument bestimmt; ohne offenen Vault keine. */
const owners = new WeakMap<Document, Appearance>();

/**
 * Darstellung ohne Vault: die neue Oberfläche im Farbschema des Systems. Lässt die Darstellung eines
 * Vaults in Ruhe, denn beim Öffnen gilt sie schon, während die Startseite noch steht. Dasselbe gilt
 * für das Aussehen des letzten Vaults beim Start und das des alten beim Wechsel.
 */
export function applyDefaultAppearance(document: Document, dark: boolean): void {
  if (owners.has(document) || showsRememberedLook(document)) return;
  const { classList } = document.body;
  classList.toggle('theme-dark', dark);
  classList.toggle('theme-light', !dark);
  classList.add(DESIGN_CLASS);
}

/**
 * Lässt das Aussehen des offenen Vaults stehen, wenn er gleich schließt, bis der nächste seines
 * gesetzt hat. Geht danach keiner auf, räumt {@link dropRememberedLook} auf.
 */
export function keepLook(document: Document): void {
  const owner = owners.get(document);
  if (owner) showLook(document, owner.css);
}

/** Es ging kein Vault auf: Das gemerkte Aussehen weicht dem ohne Vault. */
export function dropRememberedLook(document: Document): void {
  forgetLook(document);
  if (owners.has(document)) return;
  clearBody(document.body);
  applyDefaultAppearance(document, document.defaultView?.matchMedia?.(DARK_QUERY).matches ?? false);
}

export interface AppearanceOptions {
  readonly document: Document;
  readonly adapter: VaultAdapter;
  readonly config: VaultConfig;
}

/** Zuletzt gelesener Inhalt eines Stylesheets aus dem Vault. */
interface LoadedCss {
  readonly name: string;
  readonly css: string;
}

/** `Name`, sonst `Name 2`, `Name 3` …, damit sich Themes in der Liste unterscheiden. */
export function uniqueName(name: string, taken: readonly { readonly name: string }[]): string {
  const names = new Set(taken.map((each) => each.name));
  let candidate = name;
  for (let n = 2; names.has(candidate); n += 1) candidate = `${name} ${n}`;
  return candidate;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Darstellung des geöffneten Vaults (Bauplan 5, P3; Bauplan 7, „Themes“): hell oder dunkel,
 * Akzentfarbe, Schriften, das gewählte Theme aus `themes/<name>/theme.css` oder ein eigenes
 * Farbtheme aus den Einstellungen und die aktiven CSS-Snippets aus `snippets/`.
 *
 * Themes greifen, weil die ganze Oberfläche nur über Rollenvariablen färbt; die Darstellung setzt
 * deshalb nur die Klassen `theme-light`/`theme-dark` am `body`, die Variablen der Basispalette für
 * den Akzent und Schriftvariablen, und hängt Theme und Snippets als `<style>` ans Ende von
 * `<head>`. Theme vor Snippets, beide nach den Styles der App und der Plugins, damit Nutzer-CSS
 * gewinnt. Nach jeder angewandten Änderung meldet sie `css-change`, damit Canvas und Graph ihre
 * Farben neu lesen (Bauplan 7, „Farbe außerhalb von CSS“).
 */
export class Appearance {
  readonly config: VaultConfig;
  private readonly document: Document;
  private readonly adapter: VaultAdapter;
  private readonly cssChange = new Emitter<void>();
  private themeList: readonly ThemeInfo[] = [];
  private snippetList: readonly string[] = [];
  private theme: LoadedCss | null = null;
  private readonly snippetCss = new Map<string, string>();
  private themeEl: HTMLStyleElement | null = null;
  private readonly snippetEls = new Map<string, HTMLStyleElement>();
  private darkQuery: MediaQueryList | null = null;
  private readonly onSystemChange = () => this.applySync(true);
  private unsubscribeConfig: (() => void) | null = null;
  /** Nachladen nacheinander, damit eine ältere Antwort keine neuere überschreibt. */
  private cssTask: Promise<void> = Promise.resolve();
  private started = false;
  /** Farbschema, das der Editor eines Farbthemes gerade zeigt, ohne es einzustellen. */
  private previewedMode: 'light' | 'dark' | null = null;
  /** Noch nicht gespeicherter Stand eines Farbthemes, etwa während der Farbwähler offen ist. */
  private draft: ColorTheme | null = null;

  constructor(options: AppearanceOptions) {
    this.document = options.document;
    this.adapter = options.adapter;
    this.config = options.config;
  }

  get settings(): AppearanceSettings {
    return this.config.appearance;
  }

  /** Ob gerade das dunkle Farbschema gilt, auch wenn es vom System kommt. */
  get isDark(): boolean {
    if (this.previewedMode) return this.previewedMode === 'dark';
    const { mode } = this.settings;
    if (mode === 'system') return this.darkQuery?.matches ?? false;
    return mode === 'dark';
  }

  /**
   * Ob die neue Oberfläche gerade gilt: gewählt und ohne Community-Theme. Maßgeblich ist das Theme,
   * dessen CSS geladen ist; vor dem ersten Laden das eingestellte. Änderungen meldet `css-change`.
   */
  get usesNewDesign(): boolean {
    const { design, cssTheme } = this.settings;
    // Die klassische Oberfläche ist nur für den Desktop gedacht; ein Community-Theme braucht sie.
    const isWanted = design === 'mycel' || deviceKind() !== 'desktop';
    return isWanted && (this.theme?.name ?? cssTheme) === '';
  }

  /** Eigene Farbthemes dieses Vaults. */
  colorThemes(): readonly ColorTheme[] {
    return this.config.colorThemes;
  }

  /** Das geltende Farbtheme, mitgeliefert oder eigen; mit einem Community-Theme keines. */
  get colorTheme(): ColorTheme | null {
    const { colorTheme, cssTheme } = this.settings;
    if (!colorTheme || (this.theme?.name ?? cssTheme) !== '') return null;
    if (this.draft?.id === colorTheme) return this.draft;
    return [...PRESET_THEMES, ...this.colorThemes()].find(({ id }) => id === colorTheme) ?? null;
  }

  /** Installierte Themes, Stand des letzten Einlesens. */
  themes(): readonly ThemeInfo[] {
    return this.themeList;
  }

  /** Vorhandene Snippets ohne `.css`, Stand des letzten Einlesens. */
  snippets(): readonly string[] {
    return this.snippetList;
  }

  /** Das erste eigene `<style>`; Plugins hängen ihre Styles davor ein. */
  get styleAnchor(): HTMLStyleElement | null {
    return this.themeEl;
  }

  /** Liest Themes und Snippets ein und wendet die Darstellung an; vor dem ersten Rendern. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    owners.set(this.document, this);
    const view = this.document.defaultView;
    this.darkQuery = typeof view?.matchMedia === 'function' ? view.matchMedia(DARK_QUERY) : null;
    this.darkQuery?.addEventListener('change', this.onSystemChange);
    this.unsubscribeConfig = this.config.on(() => this.onConfigChange());
    this.themeEl = this.createStyle('theme');
    // Klassen und CSS wechseln zusammen, wenn alles gelesen ist (`loadCss`). Die Klassen vorab zu
    // setzen, zeigte kurz die eingebauten Farben statt der des Themes.
    await this.reload();
  }

  /** Liest Themes, Snippets und deren CSS neu ein, etwa nach „Neu laden“ in den Einstellungen. */
  reload(): Promise<void> {
    return this.queueCss(async () => {
      await this.readLists();
      this.theme = null;
      this.snippetCss.clear();
      await this.loadCss();
    });
  }

  /**
   * Übernimmt Änderungen auf der Festplatte: Konfigurationsdateien, das aktive Theme und Snippets.
   * Pfade unter `.obsidian/` übergeht das Vault-Modell, deshalb kommen sie hier direkt an.
   */
  async handleChanges(changes: readonly VaultChange[]): Promise<void> {
    if (!this.started) return;
    const { configDir } = this.config;
    const paths = changes.map((change) => normalizePath(change.path));
    const under = (folder: string) => paths.some((p) => p === folder || p.startsWith(`${folder}/`));
    const themes = under(themesFolder(configDir));
    const snippets = under(snippetsFolder(configDir));
    await this.config.handleChanges(changes);
    if (!themes && !snippets) return;
    await this.queueCss(async () => {
      await this.readLists();
      if (themes) this.theme = null;
      if (snippets) this.snippetCss.clear();
      await this.loadCss();
    });
  }

  setMode(mode: ThemeMode): Promise<void> {
    return this.config.updateAppearance({ mode });
  }

  /** Wechselt zwischen neuer und klassischer Oberfläche. */
  setDesign(design: AppDesign): Promise<void> {
    return this.config.updateAppearance({ design });
  }

  /** Wechselt das Theme; leer für das eingebaute. Ein eigenes Farbtheme gilt danach nicht mehr. */
  setTheme(name: string): Promise<void> {
    return this.config.updateAppearance({
      cssTheme: name,
      ...(this.settings.colorTheme ? { colorTheme: '' } : {}),
    });
  }

  /** Wählt ein mitgeliefertes oder eigenes Farbtheme; es ersetzt ein Community-Theme. */
  setColorTheme(id: string): Promise<void> {
    return this.config.updateAppearance({ colorTheme: id, cssTheme: '' });
  }

  /** Legt ein Farbtheme an, leer oder als Kopie, und wählt es. Liefert seine ID. */
  async createColorTheme(source?: ColorTheme): Promise<string> {
    const themes = this.colorThemes();
    const id = Math.random().toString(36).slice(2, 12);
    const theme: ColorTheme = {
      id,
      name: uniqueName(
        source ? t('appearance.copyOf', { name: source.name }) : t('appearance.customTheme'),
        themes,
      ),
      light: { ...source?.light },
      dark: { ...source?.dark },
    };
    await Promise.all([this.config.setColorThemes([...themes, theme]), this.setColorTheme(id)]);
    return id;
  }

  /** Speichert ein geändertes Farbtheme; eines, das es nicht mehr gibt, bleibt gelöscht. */
  saveColorTheme(theme: ColorTheme): Promise<void> {
    this.draft = null;
    return this.config.setColorThemes(
      this.colorThemes().map((other) => (other.id === theme.id ? theme : other)),
    );
  }

  /** Löscht ein Farbtheme. Die Funktion im Ergebnis stellt es samt Auswahl wieder her. */
  async removeColorTheme(id: string): Promise<() => Promise<void>> {
    const themes = this.colorThemes();
    const at = themes.findIndex((theme) => theme.id === id);
    const removed = themes[at];
    if (!removed) return () => Promise.resolve();
    const wasActive = this.settings.colorTheme === id;
    await Promise.all([
      this.config.setColorThemes(themes.filter((theme) => theme.id !== id)),
      ...(wasActive ? [this.config.updateAppearance({ colorTheme: '' })] : []),
    ]);
    return async () => {
      const now = this.colorThemes();
      if (now.some((theme) => theme.id === id)) return;
      await Promise.all([
        this.config.setColorThemes([...now.slice(0, at), removed, ...now.slice(at)]),
        // Wer inzwischen etwas anderes gewählt hat, behält es.
        ...(wasActive && !this.settings.colorTheme && !this.settings.cssTheme
          ? [this.setColorTheme(id)]
          : []),
      ]);
    };
  }

  /**
   * Zeigt einen ungespeicherten Stand des geltenden Farbthemes, solange der Nutzer im Farbwähler
   * zieht. Meldet kein `css-change`: Canvas und Graph lesen ihre Farben erst nach dem Speichern neu.
   */
  previewColorTheme(theme: ColorTheme | null): void {
    if (this.draft === theme || !this.started) return;
    this.draft = theme;
    this.applySync(false);
    this.renderThemeStyle();
  }

  /** Zeigt ein Farbschema, ohne es einzustellen; `null` kehrt zum eingestellten zurück. */
  previewMode(mode: 'light' | 'dark' | null): void {
    if (this.previewedMode === mode) return;
    this.previewedMode = mode;
    if (this.started) this.applySync(true);
  }

  setSnippetEnabled(name: string, enabled: boolean): Promise<void> {
    const current = this.settings.enabledCssSnippets.filter((snippet) => snippet !== name);
    return this.config.updateAppearance({
      enabledCssSnippets: enabled ? [...current, name] : current,
    });
  }

  /** Der geltende Akzent als `#rrggbb`: der eingestellte, sonst der des Themes. */
  accentColor(): string {
    if (this.ownAccent) return this.ownAccent;
    const { body, defaultView } = this.document;
    const style = defaultView?.getComputedStyle(body);
    const read = (name: string) => Number.parseFloat(style?.getPropertyValue(name) ?? '');
    const [h, s, l] = [read('--accent-h'), read('--accent-s'), read('--accent-l')];
    if (![h, s, l].every(Number.isFinite)) return hslToHex({ h: 0, s: 0, l: 50 });
    return hslToHex({ h: h!, s: s!, l: l! });
  }

  /** `#rrggbb`, oder leer für den Akzent des Themes. */
  setAccentColor(color: string): Promise<void> {
    return this.config.updateAppearance({ accentColor: color });
  }

  /** Die eingestellte Akzentfarbe; ein eigenes Farbtheme bringt seine selbst mit. */
  private get ownAccent(): string {
    return this.colorTheme ? '' : this.settings.accentColor;
  }

  setBaseFontSize(size: number): Promise<void> {
    return this.config.updateAppearance({ baseFontSize: size });
  }

  /** CSS-Liste der Schriftfamilien, oder leer für die des Themes. */
  setFont(kind: FontKind, family: string): Promise<void> {
    return this.config.updateAppearance({ [FONT_SETTING[kind]]: family.trim() });
  }

  /** Wartet, bis nachgeladenes CSS angewandt ist. */
  async whenIdle(): Promise<void> {
    let task: Promise<void>;
    do {
      task = this.cssTask;
      await task;
    } while (task !== this.cssTask);
  }

  /** Meldet jede angewandte Änderung der Darstellung (`css-change`). */
  onCssChange(listener: () => void): Disposable {
    return toDisposable(this.cssChange.on(listener));
  }

  /** Nimmt Theme, Snippets und gesetzte Variablen wieder heraus; die bleiben nach {@link keepLook}. */
  dispose(): void {
    if (!this.started) return;
    this.started = false;
    if (owners.get(this.document) === this) owners.delete(this.document);
    this.unsubscribeConfig?.();
    this.unsubscribeConfig = null;
    this.darkQuery?.removeEventListener('change', this.onSystemChange);
    this.themeEl?.remove();
    this.themeEl = null;
    for (const el of this.snippetEls.values()) el.remove();
    this.snippetEls.clear();
    this.previewedMode = null;
    this.draft = null;
    if (!showsRememberedLook(this.document)) clearBody(this.document.body);
  }

  private onConfigChange(): void {
    if (!this.started) return;
    this.applySync(false);
    // Theme oder Snippets gewechselt: CSS nachladen, was noch fehlt; meldet danach selbst.
    void this.queueCss(() => this.loadCss());
  }

  /** Was ohne Dateizugriff geht: Farbschema, Akzent, Schriften. */
  private applySync(notify: boolean): void {
    const settings = this.settings;
    const { body } = this.document;
    const dark = this.isDark;
    body.classList.toggle('theme-dark', dark);
    body.classList.toggle('theme-light', !dark);
    body.classList.toggle(DESIGN_CLASS, this.usesNewDesign);
    body.classList.toggle(DARK_ACCENT_CLASS, needsLightText(this.ownAccent));
    const colors = this.colorTheme?.[dark ? 'dark' : 'light'] ?? {};
    body.classList.toggle(LIGHT_NAV_CLASS, hasLightNavigation(colors));

    const accent = this.ownAccent ? hexToHsl(this.ownAccent) : null;
    this.setProperty('--accent-h', accent ? String(accent.h) : '');
    this.setProperty('--accent-s', accent ? `${accent.s}%` : '');
    this.setProperty('--accent-l', accent ? `${accent.l}%` : '');
    this.setProperty('--font-text-size', `${settings.baseFontSize}px`);
    for (const [kind, key] of Object.entries(FONT_SETTING)) {
      this.setProperty(`--font-${kind}-override`, String(settings[key]));
    }
    if (notify) this.cssChange.emit();
  }

  private setProperty(name: string, value: string): void {
    const { style } = this.document.body;
    if (value) style.setProperty(name, value);
    else style.removeProperty(name);
  }

  private async readLists(): Promise<void> {
    const { configDir } = this.config;
    [this.themeList, this.snippetList] = await Promise.all([
      listThemes(this.adapter, configDir),
      listSnippets(this.adapter, configDir),
    ]);
  }

  /** Lädt fehlendes CSS für Theme und aktive Snippets und setzt die `<style>`-Elemente. */
  private async loadCss(): Promise<void> {
    if (!this.started) return;
    const { cssTheme, enabledCssSnippets } = this.settings;
    const { configDir } = this.config;
    const installed = this.themeList.some((theme) => theme.name === cssTheme);
    const themeName = installed ? cssTheme : '';
    if (this.theme?.name !== themeName) {
      const css = themeName ? await this.readCss(themeCssPath(configDir, themeName)) : '';
      this.theme = { name: themeName, css };
    }
    const active = enabledCssSnippets.filter((name) => this.snippetList.includes(name));
    for (const name of active) {
      if (!this.snippetCss.has(name)) {
        this.snippetCss.set(name, await this.readCss(snippetPath(configDir, name)));
      }
    }
    if (!this.started) return;
    this.renderStyles(active);
    this.applySync(false);
    releaseRememberedLook(this.document);
    this.remember();
    this.cssChange.emit();
  }

  /** Merkt sich das Aussehen, damit der nächste Start gleich darin beginnt. */
  private remember(): void {
    const { style } = this.document.body;
    const classes = (scheme: 'light' | 'dark') => [
      `theme-${scheme}`,
      ...(this.usesNewDesign ? [DESIGN_CLASS] : []),
      ...(needsLightText(this.ownAccent) ? [DARK_ACCENT_CLASS] : []),
      ...(hasLightNavigation(this.colorTheme?.[scheme] ?? {}) ? [LIGHT_NAV_CLASS] : []),
    ];
    rememberLook(this.document, {
      mode: this.settings.mode,
      light: classes('light'),
      dark: classes('dark'),
      properties: Object.fromEntries(
        BODY_PROPERTIES.map((name) => [name, style.getPropertyValue(name)]),
      ),
      css: this.css,
    });
  }

  /** Das geltende CSS: Theme oder Farbtheme, danach die Snippets. */
  get css(): string {
    return this.ownStyles()
      .map((el) => el.textContent)
      .join('\n');
  }

  /** Die eigenen `<style>`-Elemente in ihrer Reihenfolge. */
  private ownStyles(): HTMLStyleElement[] {
    const snippets = this.snippetList.flatMap((name) => this.snippetEls.get(name) ?? []);
    return this.themeEl ? [this.themeEl, ...snippets] : snippets;
  }

  private async readCss(path: string): Promise<string> {
    try {
      return await this.adapter.read(path);
    } catch (error) {
      console.warn(`${path} konnte nicht gelesen werden:`, messageOf(error));
      return '';
    }
  }

  /** Theme, dann Snippets in der Reihenfolge des Ordners, alle am Ende von `<head>`. */
  private renderStyles(active: readonly string[]): void {
    const themeEl = this.themeEl;
    if (!themeEl) return;
    this.renderThemeStyle();

    const ordered = this.snippetList.filter((name) => active.includes(name));
    for (const [name, el] of this.snippetEls) {
      if (ordered.includes(name)) continue;
      el.remove();
      this.snippetEls.delete(name);
    }
    let previous: Element = themeEl;
    for (const name of ordered) {
      let el = this.snippetEls.get(name);
      if (!el) {
        el = this.createStyle('snippet');
        el.setAttribute('data-snippet', name);
        this.snippetEls.set(name, el);
      }
      const css = this.snippetCss.get(name) ?? '';
      if (el.textContent !== css) el.textContent = css;
      // Nur verschieben, wenn nötig: Jede Bewegung spiegeln die Popout-Fenster mit.
      if (previous.nextElementSibling !== el) previous.after(el);
      previous = el;
    }
    // Was Plugins seit dem Start angehängt haben, kommt vor das Theme.
    const { head } = this.document;
    if (head.lastElementChild !== previous) {
      head.append(...this.ownStyles());
    }
  }

  /** CSS des Community-Themes oder des eigenen Farbthemes; beide zugleich gibt es nicht. */
  private renderThemeStyle(): void {
    const { themeEl, colorTheme } = this;
    if (!themeEl) return;
    const css = colorTheme ? colorThemeCss(colorTheme) : (this.theme?.css ?? '');
    if (themeEl.textContent !== css) themeEl.textContent = css;
    if (this.theme?.name) themeEl.setAttribute('data-theme', this.theme.name);
    else themeEl.removeAttribute('data-theme');
  }

  private createStyle(kind: 'theme' | 'snippet'): HTMLStyleElement {
    const el = this.document.createElement('style');
    el.setAttribute(APPEARANCE_STYLE_ATTRIBUTE, kind);
    this.document.head.append(el);
    return el;
  }

  private queueCss(task: () => Promise<void>): Promise<void> {
    const run = this.cssTask.then(task);
    this.cssTask = run.catch((error: unknown) =>
      console.error('Darstellung konnte nicht geladen werden:', error),
    );
    return run;
  }
}
