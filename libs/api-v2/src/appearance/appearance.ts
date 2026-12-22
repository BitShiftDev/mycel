import {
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
  type ThemeInfo,
  type ThemeMode,
  type VaultAdapter,
  type VaultChange,
  type VaultConfig,
} from '@mycel/core';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import { hexToHsl, hslToHex, needsLightText } from './accent-color';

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

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** Die Darstellung, die gerade über ein Dokument bestimmt; ohne offenen Vault keine. */
const owners = new WeakMap<Document, Appearance>();

/**
 * Darstellung ohne Vault: die neue Oberfläche im Farbschema des Systems. Lässt die Darstellung eines
 * Vaults in Ruhe, denn beim Öffnen gilt sie schon, während die Startseite noch steht.
 */
export function applyDefaultAppearance(document: Document, dark: boolean): void {
  if (owners.has(document)) return;
  const { classList } = document.body;
  classList.toggle('theme-dark', dark);
  classList.toggle('theme-light', !dark);
  classList.add(DESIGN_CLASS);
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

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Darstellung des geöffneten Vaults (Bauplan 5, P3; Bauplan 7, „Themes“): hell oder dunkel,
 * Akzentfarbe, Schriften, das gewählte Theme aus `themes/<name>/theme.css` und die aktiven
 * CSS-Snippets aus `snippets/`.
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
    return design === 'mycel' && (this.theme?.name ?? cssTheme) === '';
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
    this.applySync(false);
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

  /** Wechselt das Theme; leer für das eingebaute. */
  setTheme(name: string): Promise<void> {
    return this.config.updateAppearance({ cssTheme: name });
  }

  setSnippetEnabled(name: string, enabled: boolean): Promise<void> {
    const current = this.settings.enabledCssSnippets.filter((snippet) => snippet !== name);
    return this.config.updateAppearance({
      enabledCssSnippets: enabled ? [...current, name] : current,
    });
  }

  /** Der geltende Akzent als `#rrggbb`: der eingestellte, sonst der des Themes. */
  accentColor(): string {
    if (this.settings.accentColor) return this.settings.accentColor;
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

  /** Nimmt Theme, Snippets und gesetzte Variablen wieder heraus. */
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
    const { style, classList } = this.document.body;
    classList.remove(DARK_ACCENT_CLASS);
    for (const name of [
      '--accent-h',
      '--accent-s',
      '--accent-l',
      '--font-text-size',
      ...(['interface', 'text', 'monospace'] as const).map((kind) => `--font-${kind}-override`),
    ]) {
      style.removeProperty(name);
    }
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
    body.classList.toggle(DARK_ACCENT_CLASS, needsLightText(settings.accentColor));

    const accent = settings.accentColor ? hexToHsl(settings.accentColor) : null;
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
    this.cssChange.emit();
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
    const themeCss = this.theme?.css ?? '';
    if (themeEl.textContent !== themeCss) themeEl.textContent = themeCss;
    if (this.theme?.name) themeEl.setAttribute('data-theme', this.theme.name);
    else themeEl.removeAttribute('data-theme');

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
      const own = [themeEl, ...ordered.map((name) => this.snippetEls.get(name)!)];
      head.append(...own);
    }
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
