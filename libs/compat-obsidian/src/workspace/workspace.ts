import { t } from '@mycel/i18n';
import type { Extension } from '@codemirror/state';
import {
  createLinkOpener,
  type Disposable,
  getLinkpath,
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
import { Tasks } from '../api/tasks';
import { followActiveWindow } from '../dom/active-window';
import { installDomExtensions } from '../dom/dom-extensions';
import type { MarkdownFileInfo } from '../editor/editor-fields';
import { EditorSuggests } from '../ui/editor-suggest';
import { appendMenuEntries, Menu } from '../ui/menu';
import { entryOf, wrapEntry, type TFile } from '../vault/files';
import { MarkdownView, ownEditorOf } from './markdown-view';
import type { Vault } from '../vault/vault';
import { InternalView, markdownViewOf } from './internal-view';
import { layoutFromPlugin } from './layout-import';
import { FileView, type View } from './view';
import {
  bindToLayout,
  isLooseSplit,
  layoutNodeOf,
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
import { PluginViewHost } from './view-host';

/** Wo ein neuer Tab entsteht, wie `PaneType` in `obsidian.d.ts`. */
export type PaneType = 'tab' | 'split' | 'window';

/** Größe und Lage eines neuen Fensters, wie `WorkspaceWindowInitData` in `obsidian.d.ts`. */
export interface WorkspaceWindowInitData {
  x?: number;
  y?: number;
  size?: { width?: number; height?: number };
}

/** Standardgröße wie im Layout, wenn das Plugin keine nennt. */
function windowBounds(data: WorkspaceWindowInitData | undefined) {
  return {
    width: Math.max(200, Math.round(data?.size?.width ?? 800)),
    height: Math.max(150, Math.round(data?.size?.height ?? 600)),
    ...(data?.x === undefined ? {} : { x: Math.round(data.x) }),
    ...(data?.y === undefined ? {} : { y: Math.round(data.y) }),
  };
}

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

/**
 * So lange wartet das Beenden höchstens auf die Aufgaben aus `quit`. Der Main-Prozess schließt das
 * Fenster nach 10 s ohne Antwort; Layout und Notizen sind bis dahin schon gespeichert.
 */
export const QUIT_TASKS_TIMEOUT_MS = 3000;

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
    release: (item) => {
      if (item instanceof WorkspaceLeaf) this.#options.runtime.releaseLeaf(this.#runtimeOf(item));
    },
    insert: (item, tabs, index) => {
      if (!(item instanceof WorkspaceLeaf)) return;
      const { runtime } = this.#options;
      const leaf = this.#runtimeOf(item);
      if (this.#layout.getLeafById(leaf.id)) runtime.moveLeaf(leaf, tabs.id, index);
      else runtime.adoptLeaf(leaf, tabs.id, index);
    },
  };
  #leftRibbon: WorkspaceRibbon | null = null;
  #rightRibbon: WorkspaceRibbon | null = null;
  #rootSplit: WorkspaceRoot | null = null;
  #leftSplit: WorkspaceSidedock | null = null;
  #rightSplit: WorkspaceSidedock | null = null;
  #floatingSplit: WorkspaceFloating | null = null;
  #layoutReady = false;
  #readyCallbacks: (() => unknown)[] = [];
  #announcingLayout = false;
  #pendingLayoutChange: ReturnType<typeof setTimeout> | null = null;
  readonly #editorExtensions = new Map<Extension, Disposable>();
  #lastFileKey: string | null = null;
  #lastLeafKey: string | null = null;
  readonly #lastOpenFiles: string[] = [];
  #editorOverride: MarkdownFileInfo | null = null;
  /** Dokumente eigener Fenster, auch nach dem Schließen. */
  readonly #documents = new WeakMap<LayoutWindow, Document>();
  readonly #openWindows = new Map<string, { item: WorkspaceWindow; release: () => void }>();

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
    const { popouts } = workbenchOf(options.app);
    for (const [id, window] of popouts.list()) this.#windowOpened(id, window);
    popouts.on(({ type, id, window }) => {
      if (type === 'open') this.#windowOpened(id, window);
      else this.#windowClosed(id, window);
    });
    this.#lastFileKey = this.#activeFileKey();
    this.#lastLeafKey = this.#activeLeafKey();
  }

  /**
   * Wie `Events.trigger`; `hover-link` geht an den Kanal der Seitenvorschau, der es an alle
   * Listener hier zurückgibt, damit die App und Plugins dieselben Ereignisse sehen. `link-hover` ist
   * die ältere Form mit einzelnen Argumenten, die Calendar noch benutzt.
   */
  override trigger(name: string, ...data: unknown[]): void {
    const event = data[0];
    if (name === 'hover-link' && isHoverLinkEvent(event)) {
      workbenchOf(this.#options.app).hoverLinks.trigger(event);
      return;
    }
    super.trigger(name, ...data);
    if (name === 'link-hover') this.#triggerLinkHover(data);
  }

  #triggerLinkHover([hoverParent, targetEl, linktext, sourcePath]: unknown[]): void {
    const { hoverLinks, document } = workbenchOf(this.#options.app);
    const View = document.defaultView;
    if (!View || !(targetEl instanceof View.HTMLElement)) return;
    const event = {
      // Ob Strg gedrückt sein muss, hat das Plugin schon entschieden; das Ereignis reicht es nicht mit.
      event: new View.MouseEvent('mouseover'),
      source: 'link-hover',
      hoverParent,
      targetEl,
      linktext,
      ...(typeof sourcePath === 'string' ? { sourcePath } : {}),
    };
    if (isHoverLinkEvent(event)) hoverLinks.trigger(event);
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

  /**
   * Inoffiziell (Stufe 3): Quellen der Seitenvorschau nach ID; Calendar Bases trägt seine hier
   * direkt ein und löscht sie beim Entladen.
   */
  get hoverLinkSources(): Record<string, HoverLinkSource> {
    const { hoverLinks } = workbenchOf(this.#options.app);
    return new Proxy<Record<string, HoverLinkSource>>(
      Object.fromEntries(hoverLinks.listSources()),
      {
        set: (target, id, info: HoverLinkSource) => {
          if (typeof id === 'string') hoverLinks.registerSource(id, info);
          return Reflect.set(target, id, info);
        },
        deleteProperty: (target, id) => {
          if (typeof id === 'string') hoverLinks.unregisterSource(id);
          return Reflect.deleteProperty(target, id);
        },
      },
    );
  }

  /** Inoffiziell (Stufe 3): wie `Plugin.registerEditorExtension`, ohne Abmelden beim Entladen. */
  registerEditorExtension(extension: Extension): void {
    this.unregisterEditorExtension(extension);
    const { editorExtensions } = workbenchOf(this.#options.app);
    this.#editorExtensions.set(extension, editorExtensions.register(extension));
  }

  /** Inoffiziell (Stufe 3): nimmt eine Editor-Erweiterung wieder heraus (Always Color Text). */
  unregisterEditorExtension(extension: Extension): void {
    this.#editorExtensions.get(extension)?.dispose();
    this.#editorExtensions.delete(extension);
  }

  /** Inoffiziell (Stufe 3): Gegenstück zu `Plugin.registerObsidianProtocolHandler` (Teleprompter). */
  unregisterObsidianProtocolHandler(action: string): void {
    protocolHandlersOf(this.#options.app).delete(action);
  }

  /**
   * Inoffiziell (Stufe 3): die Tab-Gruppe mit dem aktiven Tab (Homepage, Notebook Navigator);
   * `null`, wenn keiner aktiv ist.
   */
  get activeTabGroup(): WorkspaceTabs | null {
    const parent = this.activeLeaf?.parent;
    return parent instanceof WorkspaceTabs ? parent : null;
  }

  /** Inoffiziell (Stufe 3): Mycel zeichnet das Layout nach jeder Änderung von selbst neu. */
  requestUpdateLayout(): void {}

  /** Inoffiziell (Stufe 3): Handler aus `registerObsidianProtocolHandler` nach Aktion. */
  get protocolHandlers(): Map<string, ObsidianProtocolHandler> {
    return protocolHandlersOf(this.#options.app);
  }

  /** Inoffiziell (Stufe 3): die Ribbon-Leiste, siehe {@link WorkspaceRibbon}. */
  get leftRibbon(): WorkspaceRibbon {
    if (!this.#leftRibbon) {
      const workbench = workbenchOf(this.#options.app);
      this.#leftRibbon = new WorkspaceRibbon(workbench.ribbonContainerEl, workbench);
    }
    return this.#leftRibbon;
  }

  /**
   * Die rechte Ribbon-Leiste aus `obsidian.d.ts`. Mycel hat rechts keine; Plugins bekommen eine
   * leere, nicht eingehängte Leiste, damit Lesen und Ausblenden nicht scheitern.
   */
  get rightRibbon(): WorkspaceRibbon {
    if (!this.#rightRibbon) {
      const containerEl = this.#options.document.createElement('div');
      containerEl.className = 'side-dock-ribbon mod-right';
      const itemsEl = containerEl.appendChild(this.#options.document.createElement('div'));
      itemsEl.className = 'side-dock-actions';
      this.#rightRibbon = new WorkspaceRibbon(itemsEl);
    }
    return this.#rightRibbon;
  }

  /** Inoffiziell (Stufe 3): die Knöpfe zum Ein- und Ausklappen der Seitenleisten (Pane Relief). */
  get leftSidebarToggleButtonEl(): HTMLElement {
    return this.#sidebarToggle('left');
  }

  get rightSidebarToggleButtonEl(): HTMLElement {
    return this.#sidebarToggle('right');
  }

  #sidebarToggle(side: 'left' | 'right'): HTMLElement {
    const { document } = this.#options;
    const button = document.querySelector<HTMLElement>(`.mycel-sidebar-toggle.mod-${side}`);
    return button ?? document.createElement('div');
  }

  /**
   * Inoffiziell (Stufe 3): meldet eine Änderung am Layout, nachdem ein Plugin selbst Tabs oder
   * Teilungen umgebaut hat. Mycel speichert das Layout ohnehin bei jeder Änderung; hier geht nur
   * das Ereignis `layout-change` an die Plugins (Claude Sidebar, Theme Toggler).
   */
  onLayoutChange(): void {
    this.trigger('layout-change');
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

  /**
   * Zuletzt aktiver Tab unter `root` (Hauptbereich, Seitenleiste oder eigenes Fenster), ohne
   * Angabe im Hauptbereich.
   */
  getMostRecentLeaf(root?: WorkspaceItem): WorkspaceLeaf | null {
    const { runtime } = this.#options;
    if (root === this.leftSplit) return this.#wrapOrNull(runtime.getMostRecentLeaf('left'));
    if (root === this.rightSplit) return this.#wrapOrNull(runtime.getMostRecentLeaf('right'));
    if (root instanceof WorkspaceFloating) {
      return this.#wrapOrNull(runtime.getMostRecentLeaf('window'));
    }
    if (root instanceof WorkspaceWindow) {
      const recent = this.#wrapOrNull(runtime.getMostRecentLeaf('window'));
      if (recent?.getRoot() === root) return recent;
      const [first] = this.#layout.leaves(root.model);
      return first ? this.#leafOfModel(first.id) : null;
    }
    return this.#wrapOrNull(runtime.getMostRecentLeaf('main'));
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
   * Legt einen Tab in einer Teilung an: in einer Tab-Gruppe des Layouts an Stelle `index` (Plugins
   * reichen meist `leaf.parent` herein, etwa Project View und Marktodo) oder in einer freien
   * Teilung, die ein Plugin selbst erzeugt hat. Teilungen des Layouts ohne Tab-Gruppe kann Mycel
   * so noch nicht füllen.
   */
  createLeafInParent(parent: WorkspaceSplit | WorkspaceTabs, index: number): WorkspaceLeaf {
    const node = layoutNodeOf(parent);
    if (node?.type === 'tabs') {
      const model = this.#options.runtime.layout.createLeafInTabs(node, index);
      return this.#wrapOrThrow(this.#options.runtime.getLeafById(model.id));
    }
    if (!(parent instanceof WorkspaceSplit) || !isLooseSplit(parent)) {
      return notSupported(
        t('pluginErrors.inLayoutSplits', { symbol: 'Workspace.createLeafInParent' }),
      );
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

  /** Veraltet, aber noch genutzt (Calendar, Dataview, Periodic Notes): wie `getLeaf(false)`. */
  getUnpinnedLeaf(): WorkspaceLeaf {
    return this.getLeaf(false);
  }

  /**
   * Öffnet dieselbe View mit demselben Zustand in einem anderen Tab. Die alte Form nimmt nur die
   * Richtung und teilt ab, die neue zuerst den Ort wie {@link getLeaf}.
   */
  async duplicateLeaf(
    leaf: WorkspaceLeaf,
    leafType?: PaneType | boolean | SplitDirection,
    direction?: SplitDirection,
  ): Promise<WorkspaceLeaf> {
    const legacy = leafType === undefined || leafType === 'vertical' || leafType === 'horizontal';
    const target = legacy
      ? this.getLeaf('split', (leafType as SplitDirection | undefined) ?? 'vertical')
      : this.getLeaf(leafType, direction);
    const { type, state } = leaf.getViewState();
    await target.setViewState({ type, ...(state ? { state } : {}) });
    return target;
  }

  /**
   * Öffnet ein eigenes Fenster mit einem leeren Tab und liefert ihn (Excalidraw, Another Quick
   * Switcher, ExcaliBrain, Thino). Das Fenster öffnet der Host, sobald das Layout es kennt; das
   * Dokument des Tabs wechselt also kurz danach.
   */
  openPopoutLeaf(data?: WorkspaceWindowInitData): WorkspaceLeaf {
    const model = this.#layout.openWindow(windowBounds(data));
    return this.#wrapOrThrow(this.#options.runtime.getLeafById(model.id));
  }

  /** Verschiebt einen Tab in ein neues eigenes Fenster und liefert dessen Hülle. */
  moveLeafToPopout(leaf: WorkspaceLeaf, data?: WorkspaceWindowInitData): WorkspaceWindow {
    const id = this.#options.runtime.moveLeafToWindow(this.#runtimeOf(leaf), windowBounds(data));
    const window = this.#layout.floating.find((item) => item.id === id);
    if (!window) throw new Error(t('tabs.windowNotOpened'));
    return this.#windowItem(window);
  }

  /**
   * Alle Tabs einer verknüpften Gruppe (`leaf.setGroup`). Mycel merkt sich die Gruppen, Tabs einer
   * Gruppe folgen einander aber noch nicht.
   */
  getGroupLeaves(group: string): WorkspaceLeaf[] {
    const result: WorkspaceLeaf[] = [];
    this.iterateAllLeaves((leaf) => {
      if (leaf.group === group) result.push(leaf);
    });
    return result;
  }

  /**
   * Ergänzt ein Kontextmenü für einen internen Link (Breadcrumbs, Kanban): Öffnen in neuem Tab,
   * daneben oder in neuem Fenster, bei vorhandenem Ziel danach die Einträge von `file-menu`
   * (Quelle `link-context-menu`), wie sie Plugins für Dateien anmelden.
   */
  handleLinkContextMenu(
    menu: Menu,
    linktext: string,
    sourcePath: string,
    leaf?: WorkspaceLeaf,
  ): boolean {
    const open = (where: PaneType) => () =>
      void this.openLinkText(linktext, sourcePath, where).catch((error: unknown) =>
        console.error(`„${linktext}“ ließ sich nicht öffnen:`, error),
      );
    const items: [string, string, PaneType][] = [[t('menu.openInNewTab'), 'file-plus', 'tab']];
    if (!this.#layout.singlePane) {
      items.push(
        [t('menu.openBeside'), 'columns-2', 'split'],
        [t('menu.openInNewWindow'), 'external-link', 'window'],
      );
    }
    for (const [title, icon, where] of items) {
      menu.addItem((item) =>
        item.setSection('open').setTitle(title).setIcon(icon).onClick(open(where)),
      );
    }
    const file = this.#options.app.metadataCache.getFirstLinkpathDest(
      getLinkpath(linktext),
      sourcePath,
    );
    if (file) this.trigger('file-menu', menu, file, 'link-context-menu', ...(leaf ? [leaf] : []));
    return true;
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
    /** Die Liste selbst: Another Quick Switcher sichert sie und schreibt sie danach zurück. */
    lastOpenFiles: this.#lastOpenFiles,
  };

  /** Inoffiziell (Stufe 3): wie `recentFileTracker.getRecentFiles` (Quick Switcher++). */
  getRecentFiles(options?: RecentFileOptions): string[] {
    return this.recentFileTracker.getRecentFiles(options);
  }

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

  /**
   * Inoffiziell (Bauplan 6.2, Stufe 3): ruft `callback` für jeden Tab unter `item`, bis er `true`
   * liefert, und meldet dann `true`. Plugins übergeben die Argumente in beiden Reihenfolgen
   * (Homepage und make.md erst den Knoten, Hover Editor erst die Funktion und stellt um), Mycel
   * nimmt deshalb beide. Freie Teilungen von Plugins zählen mit.
   */
  iterateLeaves(
    first: WorkspaceItem | ((leaf: WorkspaceLeaf) => unknown),
    second: WorkspaceItem | ((leaf: WorkspaceLeaf) => unknown),
  ): boolean {
    const callback = typeof first === 'function' ? first : second;
    const item = typeof first === 'function' ? second : first;
    if (typeof callback !== 'function' || typeof item !== 'object' || item === null) return false;
    return visitLeaves(item, callback);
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

  /**
   * Macht einen Tab aktiv; mit `{ focus: true }` (in der alten Form das dritte Argument) bekommt
   * sein Inhalt den Fokus.
   */
  setActiveLeaf(leaf: WorkspaceLeaf, params?: unknown, focus?: boolean): void {
    this.#options.runtime.setActiveLeaf(this.#runtimeOf(leaf));
    const wanted =
      typeof params === 'object' && params !== null
        ? (params as { focus?: unknown }).focus === true
        : focus === true;
    if (wanted) leaf.setEphemeralState({ focus: true });
  }

  /**
   * Öffnet einen Link wie ein Klick darauf: Ziel über die Link-Auflösung suchen, fehlende Notizen
   * anlegen, zum Abschnitt springen.
   */
  async openLinkText(
    linktext: string,
    sourcePath: string,
    newLeaf?: PaneType | boolean,
    openViewState?: OpenViewState,
  ): Promise<void> {
    const before = this.activeLeaf;
    await this.#openLink(linktext, sourcePath, newLeaf === true ? 'tab' : (newLeaf ?? false));
    if (!openViewState) return;
    const leaf = this.#wrapOrNull(this.#options.runtime.getMostRecentContentLeaf());
    if (!leaf) return;
    const { state, eState, active } = openViewState;
    // Die Datei steht schon im Tab; hier geht es nur noch um Angaben wie `mode`.
    if (state) await leaf.view.setState({ ...leaf.view.getState(), ...state }, { history: false });
    if (eState) leaf.setEphemeralState(eState);
    if (active === false && before && before !== leaf) this.setActiveLeaf(before);
  }

  /** Layout als JSON, wie es in `.mycel/workspace.json` steht. */
  getLayout(): Record<string, unknown> {
    return this.#options.runtime.serialize() as unknown as Record<string, unknown>;
  }

  /**
   * Ersetzt das ganze Layout; die Form von {@link getLayout} und die, die Plugins aus `ViewState`
   * ableiten, gelten beide (Homepage, siehe {@link layoutFromPlugin}).
   */
  async changeLayout(workspace: unknown): Promise<void> {
    const { runtime } = this.#options;
    await runtime.replaceLayout(layoutFromPlugin(workspace, runtime.serialize()));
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

  /**
   * Vom Host vor dem Beenden der App aufzurufen, nicht beim Wechsel des Vaults; nicht Teil der
   * Plugin-API. Meldet `quit` mit {@link Tasks} und wartet auf sie, höchstens `timeoutMs`.
   */
  async runQuitTasks(timeoutMs = QUIT_TASKS_TIMEOUT_MS): Promise<void> {
    const tasks = new Tasks();
    this.trigger('quit', tasks);
    if (tasks.isEmpty()) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        console.warn(`Plugins räumen nach ${timeoutMs} ms noch auf; die App beendet trotzdem.`);
        resolve();
      }, timeoutMs);
    });
    await Promise.race([tasks.promise(), timeout]);
    clearTimeout(timer);
  }

  /** Vom Host nach dem Wiederherstellen des Layouts aufzurufen; nicht Teil der Plugin-API. */
  markLayoutReady(): void {
    if (this.#layoutReady) return;
    this.#layoutReady = true;
    const callbacks = this.#readyCallbacks;
    this.#readyCallbacks = [];
    for (const callback of callbacks) runSafely(callback);
    // Homepage wickelt die Methode ein und öffnet darin seine Startseite.
    runSafely(() => this.#options.app.runOpeningBehavior(''));
  }

  get #layout() {
    return this.#options.runtime.layout;
  }

  #windowItem(window: LayoutWindow): WorkspaceWindow {
    let item = this.#windows.get(window);
    if (!item) {
      // Bevor das Fenster offen ist, kennt nur ein Tab darin sein Dokument.
      const documentOf = () => {
        const popout = workbenchOf(this.#options.app).popouts.list().get(window.id);
        if (popout) return popout.document;
        // Beim Schließen räumen Plugins nach Dokument auf; es muss noch das des Fensters sein.
        const known = this.#documents.get(window);
        if (known) return known;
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

  /**
   * Ein eigenes Fenster ist offen: Plugins brauchen dort dieselben globalen Helfer wie im
   * Hauptfenster (`createDiv`, `activeDocument`) und hören auf `window-open`.
   */
  #windowOpened(id: string, window: Window): void {
    const model = this.#layout.floating.find((item) => item.id === id);
    if (!model) return;
    installDomExtensions(window as Window & typeof globalThis);
    const main = this.#options.document.defaultView;
    const item = this.#windowItem(model);
    const release = main ? followActiveWindow(main, window) : () => undefined;
    this.#documents.set(model, window.document);
    this.#openWindows.set(id, { item, release });
    this.trigger('window-open', item, window);
  }

  #windowClosed(id: string, window: Window): void {
    const open = this.#openWindows.get(id);
    if (!open) return;
    this.#openWindows.delete(id);
    open.release();
    this.trigger('window-close', open.item, window);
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
      openView: (runtime, view) =>
        this.#options.runtime.openView(
          runtime,
          ownEditorOf(view) ??
            new PluginViewHost(view, runtime, workbenchOf(this.#options.app).keymap),
        ),
    };
  }

  #wrapOrNull(leaf: LeafRuntime | null): WorkspaceLeaf | null {
    return leaf ? this.#wrap(leaf) : null;
  }

  #wrapOrThrow(leaf: LeafRuntime | null): WorkspaceLeaf {
    if (!leaf) throw new Error(t('pluginErrors.leafMissing'));
    return this.#wrap(leaf);
  }

  #runtimeOf(leaf: WorkspaceLeaf): LeafRuntime {
    const runtime = this.#runtimes.get(leaf);
    if (!runtime) throw new Error(t('pluginErrors.leafOfOtherWorkspace'));
    return runtime;
  }

  /** Tab und Datei des zuletzt aktiven Inhalts-Tabs; ändert sich das, folgt `file-open`. */
  #activeFileKey(): string | null {
    const leaf = this.#options.runtime.getMostRecentContentLeaf();
    return leaf ? `${leaf.id}\n${this.#options.runtime.getActiveFile() ?? ''}` : null;
  }

  /** Was der aktive Tab zeigt; solange seine View noch lädt, zählt sie als leer. */
  #activeLeafKey(): string | null {
    const leaf = this.#options.runtime.activeLeaf;
    if (!leaf) return null;
    const file = leaf.view ? leaf.getViewState().state?.['file'] : undefined;
    return [leaf.id, leaf.view?.getViewType() ?? '', typeof file === 'string' ? file : ''].join(
      '\n',
    );
  }

  #forward(event: WorkspaceEvent): void {
    switch (event.type) {
      case 'layout-change':
        this.#announceLayoutChange();
        break;
      case 'active-leaf-change':
        this.#lastLeafKey = this.#activeLeafKey();
        this.trigger('active-leaf-change', this.#wrapOrNull(event.leaf));
        this.#checkFileOpen();
        break;
      case 'view-change':
        this.#checkActiveLeaf();
        this.#checkFileOpen();
        break;
    }
  }

  /**
   * Startseiten-Plugins ersetzen in `layout-change` einen leeren Tab durch ihre View; das ändert
   * das Layout erneut, bevor die View steht, und liefe endlos im Kreis. Änderungen aus einem
   * Listener heraus meldet Mycel deshalb gesammelt, sobald der Aufruf durch ist.
   */
  #announceLayoutChange(): void {
    if (this.#announcingLayout) {
      this.#pendingLayoutChange ??= setTimeout(() => {
        this.#pendingLayoutChange = null;
        this.#announceLayoutChange();
      });
      return;
    }
    this.#announcingLayout = true;
    try {
      this.trigger('layout-change');
    } finally {
      this.#announcingLayout = false;
    }
  }

  /**
   * `active-leaf-change` kommt auch, wenn der aktive Tab eine andere Datei oder View bekommt. Plugins
   * hören oft nur darauf: Git holt sich daran den Stand für die Änderungszeichen am Rand, Editing
   * Toolbar setzt seine Leiste in die neue Ansicht.
   */
  #checkActiveLeaf(): void {
    const key = this.#activeLeafKey();
    if (key === this.#lastLeafKey) return;
    this.#lastLeafKey = key;
    this.trigger('active-leaf-change', this.activeLeaf);
  }

  #checkFileOpen(): void {
    const key = this.#activeFileKey();
    if (key === this.#lastFileKey) return;
    this.#lastFileKey = key;
    const file = this.getActiveFile();
    if (file) {
      const others = this.#lastOpenFiles.filter((path) => path !== file.path);
      // Dieselbe Liste weiterführen: `recentFileTracker` gibt sie heraus.
      this.#lastOpenFiles.splice(0, Infinity, file.path, ...others.slice(0, LAST_OPEN_LIMIT - 1));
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

/** Geht den Baum unter `item` durch, bis `callback` für einen Tab `true` liefert. */
function visitLeaves(item: WorkspaceItem, callback: (leaf: WorkspaceLeaf) => unknown): boolean {
  if (item instanceof WorkspaceLeaf) return callback(item) === true;
  const children = (item as Partial<WorkspaceParent>).children;
  if (!Array.isArray(children)) return false;
  return children.some((child) => visitLeaves(child, callback));
}
