import { VaultConfig, type Bookmarks, type SavedWorkspaces, type VaultAdapter } from '@mycel/core';
import { Appearance } from '../appearance/appearance';
import { CommandRegistry } from '../commands/command-registry';
import { ActiveEditor } from '../editor/active-editor';
import { EditorContextMenu } from '../editor/editor-context-menu';
import { EditorExtensionRegistry } from '../editor/editor-extensions';
import { EditorSuggestRegistry } from '../editor/editor-suggest';
import type { FoldStore } from '../editor/fold-store';
import { FileVisibility } from '../file-explorer/file-visibility';
import { HoverLinks } from '../hover/hover-links';
import { ExternalLibraries } from '../libraries/external-libraries';
import { IconRegistry } from '../icons/icon-registry';
import type { IssueReporter, IssueReportSource } from '../issue-report/issue-reporter';
import { Keymap } from '../keymap/keymap';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import type { MarkdownRenderService } from '../markdown/markdown-render-service';
import { FileMenus } from '../menu/file-menus';
import { PostProcessorRegistry } from '../markdown/post-processors';
import type { Properties } from '../properties/properties';
import { Tooltips } from '../tooltip/tooltips';
import { ImageZoom } from '../image-viewer/image-zoom';
import { ViewRegistry } from '../views/view-registry';
import { ContributionList } from './contribution-list';
import { Popouts } from './popouts';

/**
 * Abschnitt der Tab-Liste im Einstellungsdialog: eigene Einstellungen der App oder die Tabs von
 * Community-Plugins.
 */
export type SettingTabGroup = 'app' | 'plugins';

/** Ein Tab im Einstellungsdialog. Den Inhalt füllt der Beitragende als reines DOM. */
export interface SettingTabContribution {
  readonly id: string;
  readonly name: string;
  /** Standard `app`. */
  readonly group?: SettingTabGroup;
  /** Wird in den Einstellungsdialog gehängt, solange der Tab sichtbar ist. */
  readonly containerEl: HTMLElement;
  /** Füllt `containerEl`; ein Versprechen löst sich, sobald nachgeladener Inhalt steht. */
  display(): void | Promise<void>;
  hide(): void;
}

/** Was andere vom Einstellungsdialog brauchen, ohne ihn selbst zu kennen. */
export interface SettingsDialog {
  readonly isOpen: boolean;
  readonly activeTabId: string | null;
  open(tabId?: string): void;
  openTab(tabId: string): void;
  close(): void;
}

/**
 * Dateien des Vaults im System öffnen; nur mit Main-Prozess. Der Renderer nennt dabei nur den
 * Pfad im Vault, der Main-Prozess prüft ihn und lehnt Programme und Skripte ab.
 */
export interface SystemShell {
  /** Öffnet die Datei im Standardprogramm des Systems. */
  openWithDefaultApp(path: string): Promise<void>;
  /** Zeigt Datei oder Ordner im Dateimanager. */
  showInFolder(path: string): Promise<void>;
}

/**
 * Löschen und Umbenennen mit derselben Rückmeldung wie im Dateibaum, für Plugins
 * (`fileManager.promptForDeletion`, `promptForFileRename`).
 */
export interface FilePrompts {
  /** Legt den Eintrag in den Papierkorb und bietet Rückgängig an; `true`, wenn er weg ist. */
  trash(path: string): Promise<boolean>;
  /** Zeigt den Eintrag im Dateibaum mit Eingabefeld zum Umbenennen; `false`, wenn das nicht geht. */
  rename(path: string): Promise<boolean>;
}

/**
 * Gespeicherte Arbeitsbereiche samt den Aktionen des internen Plugins, mit denselben Hinweisen und
 * „Rückgängig“ wie im Dialog.
 */
export interface SavedWorkspacesAccess {
  readonly store: SavedWorkspaces;
  /** Speichert das aktuelle Layout unter dem Namen. */
  save(name: string): void;
  load(name: string): void;
  remove(name: string): void;
}

export interface WorkbenchOptions {
  /** Dokument des Hauptfensters; Modals und Hinweise werden dort eingehängt. */
  readonly document: Document;
  readonly vault: VaultAdapter;
  /** Container der Ribbon-Leiste, gestellt von der App-Shell. */
  readonly ribbonEl: HTMLElement;
  /** Container der Statusleiste, gestellt von der App-Shell. */
  readonly statusBarEl: HTMLElement;
  readonly icons?: IconRegistry;
  /**
   * Konfiguration des Vaults (`.obsidian/app.json`, `appearance.json` …), schon geladen. Standard:
   * eine ungelesene über `vault`, also die Voreinstellungen.
   */
  readonly config?: VaultConfig;
  /** Standard: aus `navigator` erkannt; für Kürzel mit `Mod`. */
  readonly isMac?: boolean;
}

/**
 * Die Erweiterungspunkte der Oberfläche, die eigene Funktionen und Plugins gleichermaßen nutzen
 * (Bauplan 1, Grundsatz 2).
 *
 * Die App-Shell stellt nur die Container; Einträge darin sind reines DOM, das Angular nie rendert
 * (Bauplan 4.1, Regel 3).
 */
export class Workbench {
  readonly document: Document;
  readonly vault: VaultAdapter;
  readonly commands = new CommandRegistry();
  /** Tastendrücke für Modals, Vorschlagslisten und die Kürzel der Befehle. */
  readonly keymap: Keymap;
  /** Tooltips für jedes Element mit `aria-label`, auch in Popouts (Bauplan 9.1, Punkt 7). */
  readonly tooltips: Tooltips;
  /** Doppelklick auf ein Bild in gerendertem Markdown vergrößert es, auch in Popouts. */
  readonly imageZoom: ImageZoom;
  readonly settingTabs = new ContributionList<SettingTabContribution>();
  /** Beiträge zum Fehlerbericht (Bauplan 9.2, Zeile 5), etwa die Community-Plugins. */
  readonly issueReports = new ContributionList<IssueReportSource>();
  /** View-Typen und Dateiendungen, die der Workspace öffnen kann. */
  readonly views = new ViewRegistry();
  /** Beiträge zu den Kontextmenüs von Dateien und Ordnern. */
  readonly fileMenus = new FileMenus();
  readonly icons: IconRegistry;
  /** Post-Processor-Kette der Leseansicht, für eigene Funktionen und Plugins. */
  readonly postProcessors = new PostProcessorRegistry();
  /** CodeMirror-Erweiterungen für alle Markdown-Editoren, für eigene Funktionen und Plugins. */
  readonly editorExtensions = new EditorExtensionRegistry();
  /** Schwebende Vorschläge beim Tippen im Editor, für eigene Funktionen und Plugins. */
  readonly editorSuggests: EditorSuggestRegistry;
  /**
   * Kontextmenü des Markdown-Editors: Rechtschreibvorschläge, Zwischenablage und Beiträge von
   * Plugins (`editor-menu`). Die App meldet Rechtsklicks, die der Main-Prozess weiterreicht.
   */
  readonly editorContextMenu: EditorContextMenu;
  /** Hover-Links für die Seitenvorschau: Quellen melden, die Vorschau hört zu. */
  readonly hoverLinks = new HoverLinks();
  /** Offene eigene Fenster, siehe {@link Popouts}. */
  readonly popouts = new Popouts();
  /**
   * Konfiguration des Vaults: Einstellungen, Darstellung, Typen der Eigenschaften und die
   * Einstellungen der Kern-Plugins (`daily-notes`, `templates` …).
   */
  readonly config: VaultConfig;
  /** Farbschema, Theme und Snippets; meldet `css-change` (Bauplan 5, P3). */
  readonly appearance: Appearance;
  /** Welche Dateien der Dateibaum zeigt: unterstützte und in den Einstellungen zugelassene. */
  readonly fileVisibility: FileVisibility;
  /** MathJax, Mermaid und Prism, geladen bei Bedarf (Bauplan 5, P4). */
  readonly libraries: ExternalLibraries;
  /**
   * Der Markdown-Editor im zuletzt aktiven Inhalts-Tab, mit Text und Cursor live (Bauplan 5, P4:
   * Gliederung, Wortzähler, Fußnoten). Folgt dem Workspace, sobald der Host ihn mit `connect`
   * verbindet.
   */
  readonly activeEditor: ActiveEditor;
  private renderer: MarkdownRenderService | null = null;
  private propertiesService: Properties | null = null;
  private bookmarksStore: Bookmarks | null = null;
  private savedWorkspacesAccess: SavedWorkspacesAccess | null = null;
  private settings: SettingsDialog | null = null;
  private reporter: IssueReporter | null = null;
  private foldStore: FoldStore | null = null;
  private shell: SystemShell | null = null;
  private prompts: FilePrompts | null = null;
  private readonly ribbonEl: HTMLElement;
  private readonly statusBarEl: HTMLElement;

  constructor(options: WorkbenchOptions) {
    this.document = options.document;
    this.vault = options.vault;
    this.ribbonEl = options.ribbonEl;
    this.statusBarEl = options.statusBarEl;
    this.icons = options.icons ?? new IconRegistry();
    this.keymap = new Keymap(
      options.isMac === undefined
        ? { commands: this.commands }
        : { commands: this.commands, isMac: options.isMac },
    );
    this.tooltips = new Tooltips(
      options.isMac === undefined
        ? { commands: this.commands }
        : { commands: this.commands, isMac: options.isMac },
    );
    this.imageZoom = new ImageZoom({ keymap: this.keymap, icons: this.icons });
    this.editorSuggests = new EditorSuggestRegistry(this.keymap);
    this.editorContextMenu = new EditorContextMenu({ icons: this.icons });
    this.activeEditor = new ActiveEditor(this.editorExtensions);
    this.config = options.config ?? new VaultConfig(this.vault);
    // Eigene Kürzel aus `hotkeys.json` gelten für Keymap, Befehlspalette und Tooltips.
    const config = this.config;
    this.commands.setCustomHotkeys(config.hotkeys);
    config.onHotkeys(() => this.commands.setCustomHotkeys(config.hotkeys));
    this.appearance = new Appearance({
      document: this.document,
      adapter: this.vault,
      config: this.config,
    });
    this.fileVisibility = new FileVisibility({ views: this.views, config: this.config });
    this.libraries = new ExternalLibraries({ document: this.document });
    // Diagramme tragen ihre Farben fest im SVG.
    this.appearance.onCssChange(() => {
      void this.libraries
        .refreshTheme()
        .catch((error: unknown) => console.error('Diagramme neu zeichnen fehlgeschlagen:', error));
    });
  }

  /**
   * Der Renderer für Markdown, sobald das interne Plugin der Leseansicht ihn bereitstellt; für
   * `MarkdownRenderer.render` der Kompatibilitätsschicht.
   */
  get markdownRenderer(): MarkdownRenderService | null {
    return this.renderer;
  }

  /** Stellt den Renderer bereit; `dispose()` nimmt ihn zurück. */
  provideMarkdownRenderer(renderer: MarkdownRenderService): Disposable {
    this.renderer = renderer;
    return toDisposable(() => {
      if (this.renderer === renderer) this.renderer = null;
    });
  }

  /**
   * Typen und Darstellung der Eigenschaften, sobald das interne Plugin des Editors sie
   * bereitstellt (Bauplan 5, P4); für `app.metadataTypeManager` der Kompatibilitätsschicht.
   */
  get properties(): Properties | null {
    return this.propertiesService;
  }

  /** Stellt die Eigenschaften bereit; `dispose()` nimmt sie zurück. */
  provideProperties(properties: Properties): Disposable {
    this.propertiesService = properties;
    return toDisposable(() => {
      if (this.propertiesService === properties) this.propertiesService = null;
    });
  }

  /**
   * Lesezeichen des Vaults, sobald das interne Plugin sie bereitstellt (Bauplan 5, P4); für
   * `app.internalPlugins.getPluginById('bookmarks')` der Kompatibilitätsschicht.
   */
  get bookmarks(): Bookmarks | null {
    return this.bookmarksStore;
  }

  /** Stellt die Lesezeichen bereit; `dispose()` nimmt sie zurück. */
  provideBookmarks(bookmarks: Bookmarks): Disposable {
    this.bookmarksStore = bookmarks;
    return toDisposable(() => {
      if (this.bookmarksStore === bookmarks) this.bookmarksStore = null;
    });
  }

  /**
   * Gespeicherte Arbeitsbereiche, sobald das interne Plugin sie bereitstellt (Bauplan 5, P4); für
   * `app.internalPlugins.getPluginById('workspaces')` der Kompatibilitätsschicht.
   */
  get savedWorkspaces(): SavedWorkspacesAccess | null {
    return this.savedWorkspacesAccess;
  }

  /** Stellt die Arbeitsbereiche bereit; `dispose()` nimmt sie zurück. */
  provideSavedWorkspaces(access: SavedWorkspacesAccess): Disposable {
    this.savedWorkspacesAccess = access;
    return toDisposable(() => {
      if (this.savedWorkspacesAccess === access) this.savedWorkspacesAccess = null;
    });
  }

  /**
   * Der Einstellungsdialog, sobald das interne Plugin ihn bereitstellt; für `app.setting` der
   * Kompatibilitätsschicht.
   */
  get settingsDialog(): SettingsDialog | null {
    return this.settings;
  }

  /** Stellt den Einstellungsdialog bereit; `dispose()` nimmt ihn zurück. */
  provideSettingsDialog(dialog: SettingsDialog): Disposable {
    this.settings = dialog;
    return toDisposable(() => {
      if (this.settings === dialog) this.settings = null;
    });
  }

  /** „Fehler melden“, sobald die App es bereitstellt; etwa für die Fehlerzeile eines Plugins. */
  get issueReporter(): IssueReporter | null {
    return this.reporter;
  }

  /** Stellt „Fehler melden“ bereit; `dispose()` nimmt es zurück. */
  provideIssueReporter(reporter: IssueReporter): Disposable {
    this.reporter = reporter;
    return toDisposable(() => {
      if (this.reporter === reporter) this.reporter = null;
    });
  }

  /**
   * Zugeklappte Abschnitte je Notiz, sobald der Editor sie bereitstellt; für
   * `app.foldManager` der Kompatibilitätsschicht.
   */
  get folds(): FoldStore | null {
    return this.foldStore;
  }

  /** Stellt die Faltung bereit; `dispose()` nimmt sie zurück. */
  provideFolds(folds: FoldStore): Disposable {
    this.foldStore = folds;
    return toDisposable(() => {
      if (this.foldStore === folds) this.foldStore = null;
    });
  }

  /** Standardprogramm und Dateimanager, sobald die App sie bereitstellt (nur mit Main-Prozess). */
  get systemShell(): SystemShell | null {
    return this.shell;
  }

  /** Stellt Standardprogramm und Dateimanager bereit; `dispose()` nimmt sie zurück. */
  provideSystemShell(shell: SystemShell): Disposable {
    this.shell = shell;
    return toDisposable(() => {
      if (this.shell === shell) this.shell = null;
    });
  }

  /** Löschen und Umbenennen wie im Dateibaum, sobald der Dateibaum sie bereitstellt. */
  get filePrompts(): FilePrompts | null {
    return this.prompts;
  }

  /** Stellt Löschen und Umbenennen bereit; `dispose()` nimmt sie zurück. */
  provideFilePrompts(prompts: FilePrompts): Disposable {
    this.prompts = prompts;
    return toDisposable(() => {
      if (this.prompts === prompts) this.prompts = null;
    });
  }

  /** Der Container der Ribbon-Leiste; Einträge meldet man über {@link addRibbonItem} an. */
  get ribbonContainerEl(): HTMLElement {
    return this.ribbonEl;
  }

  /** Der Container der Statusleiste; Einträge meldet man über {@link addStatusBarItem} an. */
  get statusBarContainerEl(): HTMLElement {
    return this.statusBarEl;
  }

  /** Hängt ein Element an die Ribbon-Leiste; `dispose()` entfernt es. */
  addRibbonItem(el: HTMLElement): Disposable {
    return this.attach(this.ribbonEl, el);
  }

  /** Hängt ein Element an die Statusleiste; `dispose()` entfernt es. */
  addStatusBarItem(el: HTMLElement): Disposable {
    return this.attach(this.statusBarEl, el);
  }

  private attach(containerEl: HTMLElement, el: HTMLElement): Disposable {
    containerEl.append(el);
    return toDisposable(() => el.remove());
  }
}
