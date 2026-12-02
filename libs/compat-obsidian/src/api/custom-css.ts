import {
  snippetPath,
  snippetsFolder,
  themesFolder,
  type Appearance,
  type ThemeManifest,
} from '@mycel/api-v2';

function report(action: Promise<void>): void {
  action.catch((error: unknown) =>
    console.error('Darstellung konnte nicht geändert werden:', error),
  );
}

/**
 * Inoffiziell, aber von Plugins genutzt (Bauplan 6.2, Stufe 3): `app.customCss` mit Theme,
 * Snippets und den Ordnern dafür. Form nach den Aufrufen im Korpus (Bauplan 10, Schritt 1):
 * `theme` ist der Ordnername, `themes[name].name` passt zu `setTheme(name)`, `snippets` ist eine
 * Liste von Namen, `enabledSnippets` eine Menge.
 *
 * Hülle um `workbench.appearance`; Änderungen gehen wie in der App nach `.mycel/appearance.json`.
 * Die setzenden Methoden kehren sofort zurück und wenden die Darstellung im Hintergrund an.
 */
export class CustomCss {
  readonly #appearance: Appearance;

  constructor(appearance: Appearance) {
    this.#appearance = appearance;
  }

  /** Ordnername des aktiven Themes; leer für das eingebaute. */
  get theme(): string {
    return this.#appearance.settings.cssTheme;
  }

  /** Installierte Themes nach Ordnernamen. */
  get themes(): Record<string, ThemeManifest> {
    return Object.fromEntries(
      this.#appearance.themes().map((theme) => [theme.name, { ...theme.manifest }]),
    );
  }

  /** Namen der Snippets im Ordner, ohne `.css`. */
  get snippets(): string[] {
    return [...this.#appearance.snippets()];
  }

  /** Aktive Snippets; eine Kopie, ändern geht über {@link setCssEnabledStatus}. */
  get enabledSnippets(): Set<string> {
    return new Set(this.#appearance.settings.enabledCssSnippets);
  }

  setTheme(name: string): void {
    report(this.#appearance.setTheme(name ?? ''));
  }

  setCssEnabledStatus(name: string, enabled: boolean): void {
    report(this.#appearance.setSnippetEnabled(name, enabled));
  }

  /** Liest Snippets neu ein, etwa nachdem ein Plugin eine Datei geschrieben hat. */
  readSnippets(): void {
    report(this.#appearance.reload());
  }

  readThemes(): void {
    report(this.#appearance.reload());
  }

  requestLoadSnippets(): void {
    this.readSnippets();
  }

  requestLoadTheme(): void {
    this.readThemes();
  }

  getThemeFolder(): string {
    return themesFolder(this.#appearance.config.configDir);
  }

  getThemePath(name: string): string {
    return `${this.getThemeFolder()}/${name}`;
  }

  getSnippetsFolder(): string {
    return snippetsFolder(this.#appearance.config.configDir);
  }

  /** Pfad der Snippet-Datei; ohne Namen der Ordner. */
  getSnippetPath(name?: string): string {
    return name ? snippetPath(this.#appearance.config.configDir, name) : this.getSnippetsFolder();
  }
}
