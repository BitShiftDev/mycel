import {
  createLinkOpener,
  type HoverLinkEvent,
  type HoverLinkSource,
  type LayoutLeaf,
  type LayoutSplit,
  type LayoutTabs,
  type LayoutWindow,
  type LeafMode,
  type LinkOpener,
  type MetadataCache as MetadataIndex,
  type SplitDirection,
  type Vault as VaultModel,
  type Workspace as WorkspaceRuntime,
  type WorkspaceEvent,
  type WorkspaceLeaf as LeafRuntime,
  VaultFile,
  type ViewRegistry,
  type EditorExtensionRegistry,
} from '@mycel/api-v2';
import type { App } from '../api/app';
import { workbenchOf } from '../api/app-context';
import { debounce, type Debouncer } from '../api/debounce';
import { Events } from '../api/events';
import { notSupported } from '../api/not-supported';
import { protocolHandlersOf, type ObsidianProtocolHandler } from '../api/protocol-handlers';
import type { MarkdownFileInfo } from '../editor/editor-fields';
import { EditorSuggests } from '../ui/editor-suggest';
import { appendMenuEntries, Menu } from '../ui/menu';
import { entryOf, wrapEntry, type TFile } from '../vault/files';
import { MarkdownView } from './markdown-view';
import type { Vault } from '../vault/vault';
import { InternalView, markdownViewOf } from './internal-view';
import { FileView, type View } from './view';
import {
  bindToLayout,
  isLooseSplit,
  WorkspaceContainer,
  WorkspaceFloating,
  WorkspaceItem,
  WorkspaceRoot,
  WorkspaceSidedock,
  WorkspaceSplit,
  WorkspaceTabs,
  WorkspaceWindow,
  type LayoutTree,
  type WorkspaceParent,
} from './workspace-items';
import { WorkspaceLeaf, type LeafOwner, type OpenViewState } from './workspace-leaf';
import { WorkspaceRibbon } from './workspace-ribbon';

/** Wo ein neuer Tab entsteht, wie `PaneType` in `obsidian.d.ts`. */
export type PaneType = 'tab' | 'split' | 'window';

/** Klasse einer View, für `getActiveViewOfType`. */
type ViewConstructor<T extends View> = abstract new (...args: never[]) => T;

export interface WorkspaceOptions {
  readonly app: App;
  readonly runtime: WorkspaceRuntime;
  readonly views: ViewRegistry;
  /** Für `updateOptions()`: Editor-Erweiterungen neu übernehmen. */
  readonly editorExtensions: EditorExtensionRegistry;
  readonly vault: Vault;
  readonly vaultModel: VaultModel;
  readonly metadataIndex: MetadataIndex;
  readonly document: Document;
}

/** So viele Dateien merkt sich `getLastOpenFiles()`. */
const LAST_OPEN_LIMIT = 10;

/**
 * `app.workspace` (Bauplan 6.2, Stufe 1): bildet den Workspace aus API v2 auf die Plugin-API ab.
 *
 * Tabs kommen als {@link WorkspaceLeaf}, je Tab immer dieselbe Hülle. Ereignisse folgen dem
 * Workspace aus API v2: `layout-change`, `active-leaf-change` und `file-open`, sobald sich die
 * Datei im zuletzt aktiven Inhalts-Tab ändert. Teilungen, Seitenleisten und Fenster als eigene
 * Objekte gibt es nur für die Wurzeln (`rootSplit`, `leftSplit`, `rightSplit`, `floatingSplit`).
 */
export class Workspace extends Events {
  /** Inoffiziell: die Vorschlagslisten im Editor, siehe {@link EditorSuggests}. */
  readonly editorSuggest = new EditorSuggests();
  /** Layout wird bei jeder Änderung von selbst gespeichert; Plugins dürfen trotzdem anstoßen. */
  readonly requestSaveLayout: Debouncer<[], Promise<void>> = debounce(async () => undefined);
  readonly #options: WorkspaceOptions;
  readonly #leaves = new WeakMap<LeafRuntime, WorkspaceLeaf>();
  readonly #runtimes = new WeakMap<WorkspaceLeaf, LeafRuntime>();
  readonly #openLink: LinkOpener;
  readonly #windows = new WeakMap<LayoutWindow, WorkspaceWindow>();
  /** Hüllen der inneren Knoten des Layouts, je Knoten genau eine. */
  readonly #inner = new WeakMap<LayoutSplit | LayoutTabs, WorkspaceItem>();
  readonly #tree: LayoutTree = {
    childrenOf: (node) => this.#childrenOf(node),
    parentOf: (node) => this.#parentOf(node),
  };
  #leftRibbon: WorkspaceRibbon | null = null;
  #rootSplit: WorkspaceRoot | null = null;
  #leftSplit: WorkspaceSidedock | null = null;
  #rightSplit: WorkspaceSidedock | null = null;
  #floatingSplit: WorkspaceFloating | null = null;
  #layoutReady = false;
  #readyCallbacks: (() => unknown)[] = [];
  #lastFileKey: string | null = null;
  #lastOpenFiles: string[] = [];
  #editorOverride: MarkdownFileInfo | null = null;

  constructor(options: WorkspaceOptions) {
    super();
    this.#options = options;
    this.#openLink = createLinkOpener({
      workspace: options.runtime,
      vault: options.vaultModel,
      metadataCache: options.metadataIndex,
    });
    options.runtime.on((event) => this.#forward(event));
    // Hover-Links aus der App und von Plugins laufen über denselben Kanal (Bauplan 5, P2).
    workbenchOf(options.app).hoverLinks.on((event) => super.trigger('hover-link', event));
    // Farbschema, Theme oder Snippets gewechselt: Plugins mit Canvas oder eigenen Farben lesen neu.
    workbenchOf(options.app).appearance.onCssChange(() => this.trigger('css-change'));
    workbenchOf(options.app).properties?.addMenuContributor((view, names, source) => {
      const menu = new Menu();
      this.trigger('property-menu', menu, [...names], source);
      appendMenuEntries(menu, view);
    });
    workbenchOf(options.app).fileMenus.add((view, { entry, source, leaf }) => {
      const menu = new Menu();
      const file = wrapEntry(entry, options.vault);
      this.trigger('file-menu', menu, file, source, ...(leaf ? [this.#wrap(leaf)] : []));
      view.addSeparator();
      appendMenuEntries(menu, view);
    });
    workbenchOf(options.app).fileMenus.addMany((view, { entries, source, leaf }) => {
      const menu = new Menu();
      const files = entries.map((entry) => wrapEntry(entry, options.vault));
      this.trigger('files-menu', menu, files, source, ...(leaf ? [this.#wrap(leaf)] : []));
      view.addSeparator();
      appendMenuEntries(menu, view);
    });
    // Das Kontextmenü des Editors (Rechtsklick, Menütaste): Plugins hängen Einträge an das Menü
    // aus dem Ereignis `editor-menu` (Bauplan 6.2, Stufe 1).
    workbenchOf(options.app).editorContextMenu.add((view, { view: runtime }) => {
      const menu = new Menu();
      const info = markdownViewOf(this.#wrap(runtime.leaf), runtime);
      this.trigger('editor-menu', menu, info.editor, info);
      view.addSeparator();
      appendMenuEntries(menu, view);
    });
    this.#lastFileKey = this.#activeFileKey();
  }

  /**
   * Wie `Events.trigger`; `hover-link` geht an den Kanal der Seitenvorschau, der es an alle
   * Listener hier zurückgibt, damit die App und Plugins dieselben Ereignisse sehen.
   */
  override trigger(name: string, ...data: unknown[]): void {
    const event = data[0];
    if (name === 'hover-link' && isHoverLinkEvent(event)) {
      workbenchOf(this.#options.app).hoverLinks.trigger(event);
      return;
    }
    super.trigger(name, ...data);
  }

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): wie `Plugin.registerHoverLinkSource`, aber ohne
   * Abmelden beim Entladen des Plugins.
   */
  registerHoverLinkSource(id: string, info: HoverLinkSource): void {
    workbenchOf(this.#options.app).hoverLinks.registerSource(id, info);
  }

  /** Inoffiziell (Stufe 3): Gegenstück zu {@link registerHoverLinkSource}. */
  unregisterHoverLinkSource(id: string): void {
    workbenchOf(this.#options.app).hoverLinks.unregisterSource(id);
  }

  /** Inoffiziell (Stufe 3): Handler aus `registerObsidianProtocolHandler` nach Aktion. */
  get protocolHandlers(): Map<string, ObsidianProtocolHandler> {
    return protocolHandlersOf(this.#options.app);
  }

  /** Inoffiziell (Stufe 3): die Ribbon-Leiste, siehe {@link WorkspaceRibbon}. */
  get leftRibbon(): WorkspaceRibbon {
    this.#leftRibbon ??= new WorkspaceRibbon(workbenchOf(this.#options.app).ribbonContainerEl);
    return this.#leftRibbon;
  }

  /** Ob das Layout wiederhergestellt ist; siehe {@link onLayoutReady}. */
  /** Hauptbereich im Hauptfenster (Bauplan 6.2, Stufe 2). */
  get rootSplit(): WorkspaceRoot {
    if (!this.#rootSplit) {
      this.#rootSplit = new WorkspaceRoot(this.containerEl, this.#options.document);
      bindToLayout(this.#rootSplit, this.#layout.main, this.#tree);
    }
    return this.#rootSplit;
  }

  get leftSplit(): WorkspaceSidedock {
    if (!this.#leftSplit) {
      this.#leftSplit = new WorkspaceSidedock(this.#layout, 'left', this.rootSplit);
      bindToLayout(this.#leftSplit, this.#layout.left, this.#tree);
    }
    return this.#leftSplit;
  }

  get rightSplit(): WorkspaceSidedock {
    if (!this.#rightSplit) {
      this.#rightSplit = new WorkspaceSidedock(this.#layout, 'right', this.rootSplit);
      bindToLayout(this.#rightSplit, this.#layout.right, this.#tree);
    }
    return this.#rightSplit;
  }

  /** Alle eigenen Fenster; `children` folgt dem aktuellen Layout. */
  get floatingSplit(): WorkspaceFloating {
    this.#floatingSplit ??= new WorkspaceFloating(
      () => this.#layout.floating.map((window) => this.#windowItem(window)),
      this.rootSplit,
    );
    return this.#floatingSplit;
  }

  get layoutReady(): boolean {
    return this.#layoutReady;
  }

  get activeLeaf(): WorkspaceLeaf | null {
    return this.#wrapOrNull(this.#options.runtime.activeLeaf);
  }

  /** Inhalt des Hauptfensters, `.workspace`, sonst `body`. */
  get containerEl(): HTMLElement {
    const { document } = this.#options;
    return document.querySelector<HTMLElement>('.workspace') ?? document.body;
  }

  /**
   * Die Markdown-View im aktiven Tab, auch in der Leseansicht; `null`, wenn der aktive Tab keine
   * Notiz zeigt, etwa wenn eine Seitenleiste den Fokus hat. Plugins mit eigenen Editoren setzen
   * ihren hier ein, solange er den Fokus hat (Kanban), und danach wieder `null`.
   */
  get activeEditor(): MarkdownFileInfo | null {
    if (this.#editorOverride) return this.#editorOverride;
    const view = this.activeLeaf?.view;
    return view instanceof MarkdownView ? view : null;
  }

  set activeEditor(editor: MarkdownFileInfo | null) {
    this.#editorOverride = editor;
  }

  /** Ruft `callback` sofort, wenn das Layout steht, sonst sobald es so weit ist. */
  onLayoutReady(callback: () => unknown): void {
    if (this.#layoutReady) {
      runSafely(callback);
      return;
    }
    this.#readyCallbacks.push(callback);
  }

  getLeaf(newLeaf?: PaneType | boolean, direction?: SplitDirection): WorkspaceLeaf {
    const mode: LeafMode = newLeaf === true ? 'tab' : (newLeaf ?? false);
    return this.#wrap(this.#options.runtime.getLeaf(mode, direction));
  }

  getLeafById(id: string): WorkspaceLeaf | null {
    return this.#wrapOrNull(this.#options.runtime.getLeafById(id));
  }

  /** Zuletzt aktiver Tab im Hauptbereich; andere Wurzeln kennt die Schicht noch nicht. */
  getMostRecentLeaf(_root?: unknown): WorkspaceLeaf | null {
    return this.#wrapOrNull(this.#options.runtime.getMostRecentLeaf('main'));
  }

  getLeftLeaf(split: boolean): WorkspaceLeaf {
    return this.#sideLeaf('left', split);
  }

  getRightLeaf(split: boolean): WorkspaceLeaf {
    return this.#sideLeaf('right', split);
  }

  /** Tab des Typs in einer Seitenleiste; legt ihn an, wenn es noch keinen gibt. */
  async ensureSideLeaf(
    type: string,
    side: 'left' | 'right',
    options: { active?: boolean; split?: boolean; reveal?: boolean; state?: unknown } = {},
  ): Promise<WorkspaceLeaf> {
    let leaf = this.getLeavesOfType(type)[0];
    if (!leaf) {
      leaf = this.#sideLeaf(side, options.split ?? false);
      const state = options.state as Record<string, unknown> | undefined;
      await leaf.setViewState({ type, ...(state ? { state } : {}) });
    }
    if (options.reveal ?? true) await this.revealLeaf(leaf);
    if (options.active) this.setActiveLeaf(leaf);
    return leaf;
  }

  /**
   * Legt einen Tab in einer Teilung an. Mycel kann das nur in freien Teilungen, die ein Plugin
   * selbst erzeugt hat.
   */
  createLeafInParent(parent: WorkspaceSplit, index: number): WorkspaceLeaf {
    if (!isLooseSplit(parent)) {
      return notSupported('Workspace.createLeafInParent in den Teilungen des Layouts');
    }
    const leaf = new WorkspaceLeaf(this.#options.app);
    parent.insertChild(index, leaf);
    return leaf;
  }

  /** Nur für `new WorkspaceSplit(app.workspace, …)`: das Element einer freien Teilung. */
  createSplitElement(direction: SplitDirection): HTMLElement {
    const element = this.#options.document.createElement('div');
    element.className = `workspace-split mod-${direction}`;
    return element;
  }

  /** Nur für `new WorkspaceLeaf(app)`: legt den freien Tab hinter dieser Hülle an. */
  adoptLooseLeaf(wrapper: WorkspaceLeaf): { runtime: LeafRuntime; owner: LeafOwner } {
    const runtime = this.#options.runtime.createLooseLeaf();
    this.#leaves.set(runtime, wrapper);
    this.#runtimes.set(wrapper, runtime);
    return { runtime, owner: this.#leafOwner() };
  }

  splitActiveLeaf(direction?: SplitDirection): WorkspaceLeaf {
    return this.getLeaf('split', direction);
  }

  createLeafBySplit(
    leaf: WorkspaceLeaf,
    direction?: SplitDirection,
    before?: boolean,
  ): WorkspaceLeaf {
    const runtime = this.#runtimeOf(leaf);
    const model = this.#options.runtime.layout.splitLeaf(runtime.model, direction, before);
    return this.#wrapOrThrow(this.#options.runtime.getLeafById(model.id));
  }

  getActiveViewOfType<T extends View>(type: ViewConstructor<T>): T | null {
    const view = this.activeLeaf?.view;
    return view instanceof type ? view : null;
  }

  /**
   * Inoffiziell: ruft `callback` für jeden Editor von CodeMirror 5 auf. Mycel hat nur CodeMirror 6,
   * es gibt also keinen; Admonition ruft das nach dem Anmelden seiner Modi auf.
   */
  iterateCodeMirrors(_callback: (cm: unknown) => unknown): void {}

  /**
   * Inoffiziell: die View im aktiven Tab, wenn sie eine Datei zeigt, sonst `null`. Das sind
   * `FileView`s und eigene Views von Mycel mit Datei, etwa die Notiz im Editor.
   */
  getActiveFileView(): View | null {
    const view = this.activeLeaf?.view ?? null;
    if (view instanceof FileView) return view;
    return view instanceof InternalView && view.file ? view : null;
  }

  /** Datei im zuletzt aktiven Inhalts-Tab, auch wenn gerade eine Seitenleiste den Fokus hat. */
  getActiveFile(): TFile | null {
    const path = this.#options.runtime.getActiveFile();
    return path === null ? null : this.#options.vault.getFileByPath(path);
  }

  /** Bis zu zehn zuletzt geöffnete Dateien, die neueste zuerst. */
  getLastOpenFiles(): string[] {
    return [...this.#lastOpenFiles];
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): die zuletzt geöffneten Dateien, gefiltert nach Art. */
  readonly recentFileTracker = {
    getRecentFiles: (options: RecentFileOptions = {}): string[] =>
      filterRecentFiles(this.#lastOpenFiles, options),
  };

  iterateRootLeaves(callback: (leaf: WorkspaceLeaf) => unknown): void {
    const { layout } = this.#options.runtime;
    for (const model of layout.leaves()) {
      if (layout.sideOf(model) === 'main') callback(this.#leafOfModel(model.id));
    }
  }

  iterateAllLeaves(callback: (leaf: WorkspaceLeaf) => unknown): void {
    for (const model of this.#options.runtime.layout.leaves()) {
      callback(this.#leafOfModel(model.id));
    }
  }

  getLeavesOfType(viewType: string): WorkspaceLeaf[] {
    return this.#options.runtime.getLeavesOfType(viewType).map((leaf) => this.#wrap(leaf));
  }

  detachLeavesOfType(viewType: string): void {
    for (const leaf of this.getLeavesOfType(viewType)) leaf.detach();
  }

  async revealLeaf(leaf: WorkspaceLeaf): Promise<void> {
    const runtime = this.#runtimeOf(leaf);
    this.#options.runtime.revealLeaf(runtime);
    await runtime.whenIdle();
  }

  setActiveLeaf(leaf: WorkspaceLeaf, _params?: unknown, _focus?: boolean): void {
    this.#options.runtime.setActiveLeaf(this.#runtimeOf(leaf));
  }

  /**
   * Öffnet einen Link wie ein Klick darauf: Ziel über die Link-Auflösung suchen, fehlende Notizen
   * anlegen, zum Abschnitt springen.
   */
  async openLinkText(
    linktext: string,
    sourcePath: string,
    newLeaf?: PaneType | boolean,
    _openViewState?: OpenViewState,
  ): Promise<void> {
    await this.#openLink(linktext, sourcePath, newLeaf === true ? 'tab' : (newLeaf ?? false));
  }

  /** Layout als JSON, wie es in `.mycel/workspace.json` steht. */
  getLayout(): Record<string, unknown> {
    return this.#options.runtime.serialize() as unknown as Record<string, unknown>;
  }

  changeLayout(_workspace: unknown): Promise<void> {
    return notSupported('Workspace.changeLayout');
  }

  /**
   * Übernimmt geänderte Editor-Erweiterungen in alle offenen Editoren, etwa nachdem ein Plugin
   * sein Array aus `registerEditorExtension` geändert hat.
   */
  updateOptions(): void {
    this.#options.editorExtensions.refresh();
  }

  /** Die Hülle zu einem Tab aus API v2; nicht Teil der Plugin-API. */
  wrapLeaf(leaf: LeafRuntime): WorkspaceLeaf {
    return this.#wrap(leaf);
  }

  /** Vom Host nach dem Wiederherstellen des Layouts aufzurufen; nicht Teil der Plugin-API. */
  markLayoutReady(): void {
    if (this.#layoutReady) return;
    this.#layoutReady = true;
    const callbacks = this.#readyCallbacks;
    this.#readyCallbacks = [];
    for (const callback of callbacks) runSafely(callback);
  }

  get #layout() {
    return this.#options.runtime.layout;
  }

  #windowItem(window: LayoutWindow): WorkspaceWindow {
    let item = this.#windows.get(window);
    if (!item) {
      // Das Dokument des Fensters kennt nur ein Tab darin; ohne Tab gilt das Hauptdokument.
      const documentOf = () => {
        const [first] = this.#layout.leaves(window);
        const runtime = first ? this.#options.runtime.getLeafById(first.id) : null;
        return runtime?.containerEl.ownerDocument ?? this.#options.document;
      };
      item = new WorkspaceWindow(window, documentOf);
      bindToLayout(item, window, this.#tree);
      this.#windows.set(window, item);
    }
    return item;
  }

  /** Die Hülle eines Knotens im Layout; innere Knoten legt sie beim ersten Zugriff an. */
  #itemOf(node: LayoutSplit | LayoutTabs): WorkspaceItem {
    const layout = this.#layout;
    if (node.type === 'split') {
      if (node === layout.main) return this.rootSplit;
      if (node === layout.left) return this.leftSplit;
      if (node === layout.right) return this.rightSplit;
      if (layout.floating.includes(node as LayoutWindow)) {
        return this.#windowItem(node as LayoutWindow);
      }
    }
    let item = this.#inner.get(node);
    if (!item) {
      if (node.type === 'tabs') {
        item = new WorkspaceTabs();
      } else {
        const element = this.#options.document.createElement('div');
        element.className = `workspace-split mod-${node.direction}`;
        item = new WorkspaceSplit(element);
      }
      bindToLayout(item, node, this.#tree);
      this.#inner.set(node, item);
    }
    return item;
  }

  #childrenOf(node: LayoutSplit | LayoutTabs): WorkspaceItem[] {
    if (node.type === 'split') return node.children.map((child) => this.#itemOf(child));
    return node.children.flatMap((child) => {
      const runtime = this.#options.runtime.getLeafById(child.id);
      return runtime ? [this.#wrap(runtime)] : [];
    });
  }

  #parentOf(node: LayoutSplit | LayoutTabs | LayoutLeaf): WorkspaceParent | null {
    // Freie Tabs verweisen im Modell auf den Hauptbereich, hängen aber in keinem Baum.
    if (node.type === 'leaf' && !this.#layout.getLeafById(node.id)) return null;
    const parent = node.parent;
    return parent ? (this.#itemOf(parent) as WorkspaceParent) : null;
  }

  #rootOf(leaf: LeafRuntime): WorkspaceItem {
    switch (this.#layout.sideOf(leaf.model)) {
      case 'left':
        return this.leftSplit;
      case 'right':
        return this.rightSplit;
      case 'window': {
        const window = this.#layout.windowOf(leaf.model);
        return window ? this.#windowItem(window) : this.rootSplit;
      }
      default:
        return this.rootSplit;
    }
  }

  #containerOf(leaf: LeafRuntime): WorkspaceContainer {
    const window = this.#layout.windowOf(leaf.model);
    return window ? this.#windowItem(window) : this.rootSplit;
  }

  #sideLeaf(side: 'left' | 'right', split: boolean): WorkspaceLeaf {
    const model = this.#options.runtime.layout.createDockLeaf(side, split);
    return this.#leafOfModel(model.id);
  }

  #leafOfModel(id: string): WorkspaceLeaf {
    return this.#wrapOrThrow(this.#options.runtime.getLeafById(id));
  }

  #wrap(leaf: LeafRuntime): WorkspaceLeaf {
    let wrapper = this.#leaves.get(leaf);
    if (!wrapper) {
      wrapper = new WorkspaceLeaf(leaf, this.#leafOwner());
      bindToLayout(wrapper, leaf.model, this.#tree);
      this.#leaves.set(leaf, wrapper);
      this.#runtimes.set(wrapper, leaf);
    }
    return wrapper;
  }

  #leafOwner(): LeafOwner {
    return {
      app: this.#options.app,
      setActiveLeaf: (item) => this.setActiveLeaf(item),
      viewTypeForExtension: (extension) => this.#options.views.typeForExtension(extension),
      pendingMetadata: (file) => {
        const entry = entryOf(file);
        return entry instanceof VaultFile ? this.#options.metadataIndex.ensureIndexed(entry) : null;
      },
      rootOf: (runtime) => this.#rootOf(runtime),
      containerOf: (runtime) => this.#containerOf(runtime),
    };
  }

  #wrapOrNull(leaf: LeafRuntime | null): WorkspaceLeaf | null {
    return leaf ? this.#wrap(leaf) : null;
  }

  #wrapOrThrow(leaf: LeafRuntime | null): WorkspaceLeaf {
    if (!leaf) throw new Error('Der Tab fehlt im Workspace.');
    return this.#wrap(leaf);
  }

  #runtimeOf(leaf: WorkspaceLeaf): LeafRuntime {
    const runtime = this.#runtimes.get(leaf);
    if (!runtime) throw new Error('Unbekannter Tab: nicht über diesen Workspace erhalten.');
    return runtime;
  }

  /** Tab und Datei des zuletzt aktiven Inhalts-Tabs; ändert sich das, folgt `file-open`. */
  #activeFileKey(): string | null {
    const leaf = this.#options.runtime.getMostRecentContentLeaf();
    return leaf ? `${leaf.id}\n${this.#options.runtime.getActiveFile() ?? ''}` : null;
  }

  #forward(event: WorkspaceEvent): void {
    switch (event.type) {
      case 'layout-change':
        this.trigger('layout-change');
        break;
      case 'active-leaf-change':
        this.trigger('active-leaf-change', this.#wrapOrNull(event.leaf));
        this.#checkFileOpen();
        break;
      case 'view-change':
        this.#checkFileOpen();
        break;
    }
  }

  #checkFileOpen(): void {
    const key = this.#activeFileKey();
    if (key === this.#lastFileKey) return;
    this.#lastFileKey = key;
    const file = this.getActiveFile();
    if (file) {
      this.#lastOpenFiles = [
        file.path,
        ...this.#lastOpenFiles.filter((path) => path !== file.path),
      ].slice(0, LAST_OPEN_LIMIT);
    }
    this.trigger('file-open', file);
  }
}

/** Welche Dateien `recentFileTracker.getRecentFiles` liefert; ohne Angabe nur Notizen. */
export interface RecentFileOptions {
  showMarkdown?: boolean;
  showCanvas?: boolean;
  showImages?: boolean;
  showNonImageAttachments?: boolean;
  maxCount?: number;
}

const IMAGE_EXTENSIONS = new Set(['avif', 'bmp', 'gif', 'jpeg', 'jpg', 'png', 'svg', 'webp']);

function filterRecentFiles(paths: readonly string[], options: RecentFileOptions): string[] {
  const wanted = (path: string) => {
    const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
    if (extension === 'md') return options.showMarkdown ?? true;
    if (extension === 'canvas') return options.showCanvas ?? false;
    if (IMAGE_EXTENSIONS.has(extension)) return options.showImages ?? false;
    return options.showNonImageAttachments ?? false;
  };
  return paths.filter(wanted).slice(0, options.maxCount ?? LAST_OPEN_LIMIT);
}

/** Ob `workspace.trigger('hover-link', data)` brauchbare Daten bekommen hat. */
function isHoverLinkEvent(data: unknown): data is HoverLinkEvent {
  if (typeof data !== 'object' || data === null) return false;
  const candidate = data as Partial<HoverLinkEvent>;
  return (
    typeof candidate.linktext === 'string' &&
    typeof candidate.source === 'string' &&
    typeof candidate.event === 'object' &&
    candidate.event !== null &&
    typeof candidate.hoverParent === 'object' &&
    candidate.hoverParent !== null
  );
}

function runSafely(callback: () => unknown): void {
  try {
    const result = callback();
    if (result instanceof Promise) result.catch((error: unknown) => reportReadyError(error));
  } catch (error) {
    reportReadyError(error);
  }
}

function reportReadyError(error: unknown): void {
  console.error('Fehler in einem onLayoutReady-Callback:', error);
}
