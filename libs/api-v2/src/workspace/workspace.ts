import { t } from '@mycel/i18n';
import {
  Emitter,
  EMPTY_VIEW_TYPE,
  LayoutDock,
  LayoutLeaf,
  LayoutSplit,
  LayoutTabs,
  LayoutWindow,
  type LayoutJson,
  type LayoutRootSide,
  type LeafMode,
  type SplitDirection,
  type Unsubscribe,
  type ViewState,
  type WindowBounds,
  WorkspaceLayout,
} from '@mycel/core';
import type { IconRegistry } from '../icons/icon-registry';
import { type Disposable, toDisposable } from '../lifecycle/disposable';
import { EmptyView, type EmptyViewContent, MissingView } from '../views/builtin-views';
import type { WorkspaceView } from '../views/view';
import type { ViewRegistry } from '../views/view-registry';
import {
  CALENDAR_VIEW_TYPE,
  folderOfState,
  folderPageState,
  INBOX_VIEW_TYPE,
  isPageState,
  MAP_VIEW_TYPE,
  TODAY_VIEW_TYPE,
} from './folder-page';
import { columnsFitting, firstColumn } from './trail-columns';
import { WorkspaceLeaf } from './workspace-leaf';
import type {
  DockSnapshot,
  LeafSnapshot,
  SplitSnapshot,
  TabsSnapshot,
  TrailSnapshot,
  WindowSnapshot,
  WorkspaceSnapshot,
} from './workspace-snapshot';

export type WorkspaceEvent =
  /** Struktur, sichtbare Tabs oder Seitenleisten haben sich geändert. */
  | { readonly type: 'layout-change' }
  /**
   * Titel oder Icon eines Tabs haben sich geändert. Eigenes Ereignis, weil Plugins `layout-change`
   * hören und darin oft `updateHeader()` rufen; das darf keine Schleife auslösen.
   */
  | { readonly type: 'header-change'; readonly leaf: WorkspaceLeaf }
  | { readonly type: 'active-leaf-change'; readonly leaf: WorkspaceLeaf | null }
  /** Ein Tab zeigt eine andere View oder einen anderen Zustand, etwa eine andere Datei. */
  | { readonly type: 'view-change'; readonly leaf: WorkspaceLeaf };

export interface WorkspaceOptions {
  readonly document: Document;
  readonly layout: WorkspaceLayout;
  readonly views: ViewRegistry;
  /** Icons der Tab-Köpfe; ohne sie bleiben die Köpfe ohne Bild. */
  readonly icons?: IconRegistry;
  /** Fehler beim Öffnen und Schließen von Views; Standard ist `console.error`. */
  readonly onError?: (error: unknown) => void;
  /**
   * Öffnet eine Datei des Vaults (vault-relativer Pfad) mit dem Standardprogramm des Systems;
   * Ziel von {@link Workspace.openFileOrSystem} für Formate ohne Ansicht. Ohne sie (Browser,
   * Tests) bleibt es beim Fehler von {@link Workspace.openFile}.
   */
  readonly openInSystem?: (path: string) => Promise<void>;
}

/** Endung eines Pfads ohne Punkt; leer, wenn es keine gibt. */
function extensionOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot + 1);
}

/** Eine Seite wie die eines Ordners braucht die ganze Breite. */
function isPage(leaf: LayoutLeaf): boolean {
  return isPageState(leaf.view);
}

/**
 * Der Workspace zur Laufzeit (Bauplan 5, P1): hält zu jedem Tab des {@link WorkspaceLayout} die
 * laufende View und ihr DOM.
 *
 * Das Layout-Modell ist die einzige Quelle für die Struktur. Der Workspace hört auf dessen
 * Ereignisse, öffnet und schließt Views und pflegt die Zustandsklassen der Tabs (`mod-active`,
 * `hidden`). Die Angular-Shell zeichnet aus {@link snapshot} Teilungen und Tab-Leisten und hängt
 * die fertigen Tab-Elemente nur ein.
 */
export class Workspace {
  readonly layout: WorkspaceLayout;
  private readonly document: Document;
  private readonly views: ViewRegistry;
  private readonly icons: IconRegistry | null;
  private readonly leaves = new Map<LayoutLeaf, WorkspaceLeaf>();
  /** Tabs außerhalb des Layouts, siehe {@link createLooseLeaf}. */
  private readonly looseLeaves = new Set<WorkspaceLeaf>();
  private readonly events: Emitter<WorkspaceEvent>;
  private readonly onError: (error: unknown) => void;
  private readonly openInSystem: ((path: string) => Promise<void>) | null;
  private readonly subscriptions: Unsubscribe[];
  private disposed = false;
  /** Läuft, solange {@link replaceLayout} arbeitet; weitere Aufrufe warten. */
  private replacing: Promise<void> = Promise.resolve();
  /** Breite der Tab-Gruppen in Pixeln, siehe {@link setTabsWidth}. */
  private readonly tabsWidths = new WeakMap<LayoutTabs, number>();
  /** Erste offene Spalte je Pfad; der Schlüssel ist die Kennung des Pfads. */
  private readonly firstColumns = new Map<string, LayoutLeaf>();
  /** Tabs, die gerade als Spalte offen sind; alle übrigen eines Pfads sind Streifen. */
  private columns: ReadonlySet<LayoutLeaf> = new Set();
  /** Inhalt leerer Tabs, siehe {@link setEmptyViewContent}. */
  private emptyContent: EmptyViewContent | null = null;

  constructor(options: WorkspaceOptions) {
    this.layout = options.layout;
    this.document = options.document;
    this.views = options.views;
    this.icons = options.icons ?? null;
    this.onError = options.onError ?? ((error) => console.error('Fehler in einer View:', error));
    this.openInSystem = options.openInSystem ?? null;
    this.events = new Emitter(this.onError);

    for (const model of this.layout.leaves()) this.addLeaf(model);
    this.subscriptions = [
      this.layout.on((event) => {
        switch (event.type) {
          case 'leaf-added':
            this.addLeaf(event.leaf);
            break;
          case 'leaf-removed':
            this.removeLeaf(event.leaf);
            break;
          case 'view-changed':
            void this.mount(this.leafOf(event.leaf), event.leaf.view).catch(this.onError);
            break;
          case 'active-leaf-changed':
            this.events.emit({ type: 'active-leaf-change', leaf: this.activeLeaf });
            break;
          case 'changed':
            this.updateLeafClasses();
            this.events.emit({ type: 'layout-change' });
            break;
        }
      }),
      this.views.onChange((type) => this.remountType(type)),
    ];
    this.updateLeafClasses();
  }

  on(listener: (event: WorkspaceEvent) => void): Unsubscribe {
    return this.events.on(listener);
  }

  /** Erfüllt sich, wenn alle angefangenen View-Wechsel abgeschlossen sind. */
  async whenIdle(): Promise<void> {
    await Promise.all(this.openLeaves().map((leaf) => leaf.whenIdle()));
  }

  get activeLeaf(): WorkspaceLeaf | null {
    // Während sich das Layout ändert, kann der aktive Tab schon feststehen, ohne dass es ihn hier
    // gibt; Zuhörer, die gerade dann fragen, bekommen `null` statt eines Fehlers.
    const model = this.layout.activeLeaf;
    return model ? (this.leaves.get(model) ?? null) : null;
  }

  getLeafById(id: string): WorkspaceLeaf | null {
    const model = this.layout.getLeafById(id);
    return model ? this.leafOf(model) : null;
  }

  getMostRecentLeaf(side: LayoutRootSide = 'main'): WorkspaceLeaf | null {
    const model = this.layout.getMostRecentLeaf(side);
    return model ? this.leafOf(model) : null;
  }

  /** Siehe `WorkspaceLayout.getLeaf`: Tab zum Öffnen von Inhalten im Hauptbereich. */
  getLeaf(mode: LeafMode = false, direction: SplitDirection = 'vertical'): WorkspaceLeaf {
    return this.leafOf(this.layout.getLeaf(mode, direction));
  }

  getLeavesOfType(type: string): WorkspaceLeaf[] {
    return this.layout
      .leaves()
      .filter((model) => model.view.type === type)
      .map((model) => this.leafOf(model));
  }

  /** Der zuletzt aktive Tab für Inhalte, im Hauptbereich oder in einem eigenen Fenster. */
  getMostRecentContentLeaf(): WorkspaceLeaf | null {
    // Beim Beenden schließt `dispose()` die Views, während Zuhörer noch auf Ereignisse reagieren
    // und nach dem aktiven Tab fragen; danach gibt es keinen mehr.
    if (this.disposed) return null;
    const model = this.layout.getMostRecentContentLeaf();
    return model ? this.leafOf(model) : null;
  }

  /** Pfad der Datei im zuletzt aktiven Inhalts-Tab. */
  getActiveFile(): string | null {
    const file = this.getMostRecentContentLeaf()?.getViewState().state?.['file'];
    return typeof file === 'string' ? file : null;
  }

  /** Pfad des Ordners, dessen Seite der zuletzt aktive Inhalts-Tab zeigt. */
  getActiveFolder(): string | null {
    const leaf = this.getMostRecentContentLeaf();
    return leaf ? this.folderOf(leaf) : null;
  }

  /**
   * Ein freier Tab, den der Aufrufer selbst in sein DOM hängt; Plugins bauen damit eingebettete
   * Ansichten (Excalidraw, Bauplan 6.2, Stufe 3). Er gehört nicht zum Layout: Er wird nicht
   * gespeichert, ist nie aktiv, steht in keiner Tab-Liste und meldet keine Ereignisse.
   */
  createLooseLeaf(): WorkspaceLeaf {
    const model = this.layout.createLooseLeaf();
    const leaf = this.createRuntimeLeaf(model);
    this.looseLeaves.add(leaf);
    void this.mount(leaf, model.view).catch(this.onError);
    return leaf;
  }

  /** Ob der Tab noch offen ist, im Layout oder frei. */
  isOpen(leaf: WorkspaceLeaf): boolean {
    return this.leaves.get(leaf.model) === leaf || this.looseLeaves.has(leaf);
  }

  /**
   * Legt fest, was ein leerer Tab zeigt (Mycels Inhalt kommt vom `newTabPlugin` in `libs/ui`).
   * Offene leere Tabs zeichnen sofort neu; nach dem Freigeben gilt wieder der schlichte Satz.
   */
  setEmptyViewContent(content: EmptyViewContent): Disposable {
    this.emptyContent = content;
    this.renderEmptyViews();
    return toDisposable(() => {
      if (this.emptyContent !== content) return;
      this.emptyContent = null;
      this.renderEmptyViews();
    });
  }

  private renderEmptyViews(): void {
    for (const leaf of this.openLeaves()) {
      if (leaf.view instanceof EmptyView) leaf.view.render();
    }
  }

  /** Alle Tabs, auch die in eigenen Fenstern und die, die Plugins selbst eingebettet haben. */
  openLeaves(): WorkspaceLeaf[] {
    return [...this.leaves.values(), ...this.looseLeaves];
  }

  setActiveLeaf(leaf: WorkspaceLeaf): void {
    if (this.looseLeaves.has(leaf)) return;
    this.layout.setActiveLeaf(leaf.model);
  }

  /** Macht einen Tab sichtbar und klappt seine Seitenleiste auf, ohne ihn zu aktivieren. */
  revealLeaf(leaf: WorkspaceLeaf): void {
    if (this.looseLeaves.has(leaf)) return;
    const side = this.layout.sideOf(leaf.model);
    if (side === 'left' || side === 'right') this.layout.setDockCollapsed(side, false);
    const tabs = leaf.model.parent;
    const index = tabs.children.indexOf(leaf.model);
    if (tabs.current !== index) {
      tabs.current = index;
      this.updateLeafClasses();
      this.events.emit({ type: 'layout-change' });
    }
  }

  async setViewState(leaf: WorkspaceLeaf, state: ViewState): Promise<void> {
    if (this.looseLeaves.has(leaf)) {
      leaf.model.view = state;
      return this.mount(leaf, state);
    }
    const pinned = state.pinned ?? leaf.model.view.pinned;
    this.layout.setViewState(leaf.model, { ...state, ...(pinned ? { pinned } : {}) });
    await leaf.whenIdle();
  }

  /**
   * Zeigt eine schon erzeugte View in einem Tab, statt sie über ihren Typ anzulegen
   * (`WorkspaceLeaf.open` in `obsidian.d.ts`). Ist der Typ nicht angemeldet, bleibt nach einem
   * Neustart nur der Platzhalter für fehlende Ansichten.
   */
  async openView(leaf: WorkspaceLeaf, view: WorkspaceView): Promise<void> {
    await leaf.enqueue(async () => {
      if (!this.isOpen(leaf)) return;
      await this.closeView(leaf);
      leaf.setView(view);
      leaf.containerEl.replaceChildren(view.containerEl);
      await view.open();
      leaf.model.view = leaf.getViewState();
      if (this.looseLeaves.has(leaf)) return;
      this.updateHeader(leaf);
      this.events.emit({ type: 'view-change', leaf });
      this.events.emit({ type: 'layout-change' });
    });
  }

  detachLeaf(leaf: WorkspaceLeaf): void {
    if (this.looseLeaves.delete(leaf)) {
      this.discard(leaf);
      return;
    }
    this.layout.detachLeaf(leaf.model);
  }

  /**
   * Löst einen Tab aus dem Layout, ohne seine View zu schließen; danach ist er frei wie einer aus
   * {@link createLooseLeaf}. Hover Editor macht so aus einem Tab ein schwebendes Fenster.
   */
  releaseLeaf(leaf: WorkspaceLeaf): void {
    if (this.leaves.get(leaf.model) !== leaf) return;
    this.leaves.delete(leaf.model);
    this.looseLeaves.add(leaf);
    leaf.containerEl.remove();
    leaf.tabHeader.el.remove();
    this.layout.releaseLeaf(leaf.model);
  }

  /** Hängt einen freien Tab samt laufender View in die Tab-Gruppe mit der ID. */
  adoptLeaf(leaf: WorkspaceLeaf, tabsId: string, index?: number): void {
    if (!this.looseLeaves.has(leaf)) return;
    const tabs = this.tabsById(tabsId);
    this.looseLeaves.delete(leaf);
    this.leaves.set(leaf.model, leaf);
    this.updateHeader(leaf);
    this.layout.adoptLeaf(leaf.model, tabs, index);
  }

  /** Verschiebt einen Tab in die Tab-Gruppe mit der ID, an den Index oder ans Ende. */
  moveLeaf(leaf: WorkspaceLeaf, tabsId: string, index?: number): void {
    this.layout.moveLeaf(leaf.model, this.tabsById(tabsId), index);
  }

  /** Legt einen Tab neben der Tab-Gruppe mit der ID ab (siehe `WorkspaceLayout.moveLeafBeside`). */
  moveLeafBeside(
    leaf: WorkspaceLeaf,
    tabsId: string,
    direction: SplitDirection,
    before = false,
  ): void {
    this.layout.moveLeafBeside(leaf.model, this.tabsById(tabsId), direction, before);
  }

  /** Verschiebt einen Tab in ein neues eigenes Fenster und liefert dessen ID. */
  moveLeafToWindow(leaf: WorkspaceLeaf, bounds?: WindowBounds): string {
    return this.layout.moveLeafToWindow(leaf.model, bounds).id;
  }

  /**
   * Teilt neben einem Tab ab und öffnet dort dieselbe View mit demselben Zustand, etwa dieselbe
   * Datei, wie „Rechts teilen“ in der Tab-Leiste.
   */
  async splitLeaf(leaf: WorkspaceLeaf, direction: SplitDirection): Promise<WorkspaceLeaf> {
    const state = leaf.getViewState();
    const created = this.leafOf(this.layout.splitLeaf(leaf.model, direction));
    await created.setViewState({
      type: state.type,
      ...(state.state ? { state: state.state } : {}),
    });
    this.setActiveLeaf(created);
    return created;
  }

  /** Schließt ein eigenes Fenster samt Tabs; unbekannte IDs werden ignoriert. */
  closeWindow(windowId: string): void {
    const window = this.layout.floating.find((item) => item.id === windowId);
    if (window) this.layout.closeWindow(window);
  }

  setWindowBounds(windowId: string, bounds: WindowBounds): void {
    const window = this.layout.floating.find((item) => item.id === windowId);
    if (window) this.layout.setWindowBounds(window, bounds);
  }

  /** Setzt die Anteile der Kinder der Teilung mit der ID (siehe `WorkspaceLayout.setSizes`). */
  resizeSplit(splitId: string, sizes: readonly number[]): void {
    const split = this.layout.findNode(splitId);
    if (!(split instanceof LayoutSplit)) throw new Error(t('errors.splitMissing', { id: splitId }));
    this.layout.setSizes(split, sizes);
  }

  /**
   * Öffnet eine Datei mit der View, die für ihre Endung registriert ist. Wirft, wenn es keine
   * gibt; wer auch solche Dateien öffnen will, nimmt {@link openFileOrSystem}.
   */
  async openFile(path: string, mode: LeafMode = false): Promise<WorkspaceLeaf> {
    return this.openInLeaf(path, () => this.getLeaf(mode));
  }

  /** Den Tab liefert `target` erst, wenn feststeht, dass es für die Datei eine Ansicht gibt. */
  private async openInLeaf(path: string, target: () => WorkspaceLeaf): Promise<WorkspaceLeaf> {
    const extension = extensionOf(path);
    const type = this.views.typeForExtension(extension);
    if (!type) {
      throw new Error(t('errors.noViewFor', { extension }));
    }
    const leaf = target();
    await leaf.setViewState({ type, state: { file: path } });
    this.setActiveLeaf(leaf);
    return leaf;
  }

  /**
   * Öffnet eine Datei wie {@link openFile}; gibt es für ihre Endung keine Ansicht, übernimmt das
   * Standardprogramm des Systems (Option `openInSystem`), und das Ergebnis ist `null`. Das ist der
   * Weg für Klicks auf Dateien im Dateibaum und auf Links: Ein `.docx` im Vault soll sich öffnen
   * lassen, statt mit „keine Ansicht“ zu enden. Ob Mycel eine Ansicht hat, prüft der Workspace bei
   * jedem Aufruf neu, damit Endungen, die ein Plugin später anmeldet, in Mycel bleiben.
   */
  async openFileOrSystem(path: string, mode: LeafMode = false): Promise<WorkspaceLeaf | null> {
    return this.openFileIn(path, () => this.getLeaf(mode));
  }

  private async openFileIn(
    path: string,
    target: () => WorkspaceLeaf,
  ): Promise<WorkspaceLeaf | null> {
    if (this.views.typeForExtension(extensionOf(path)) || !this.openInSystem) {
      return this.openInLeaf(path, target);
    }
    await this.openInSystem(path);
    return null;
  }

  /** Ob Links Spalten nebeneinander öffnen (neue Oberfläche), siehe {@link followFile}. */
  get trailsEnabled(): boolean {
    return this.layout.trailsEnabled;
  }

  setTrailsEnabled(enabled: boolean): void {
    if (this.layout.trailsEnabled === enabled) return;
    this.layout.trailsEnabled = enabled;
    this.updateLeafClasses();
    this.events.emit({ type: 'layout-change' });
  }

  /** Die Shell meldet die Breite einer Tab-Gruppe; davon hängt ab, wie viele Spalten passen. */
  setTabsWidth(tabsId: string, width: number): void {
    const tabs = this.layout.findNode(tabsId);
    if (!(tabs instanceof LayoutTabs) || this.tabsWidths.get(tabs) === width) return;
    this.tabsWidths.set(tabs, width);
    if (tabs.children.every((leaf) => leaf.trail === null)) return;
    const before = this.columns;
    this.updateLeafClasses();
    const same = before.size === this.columns.size && [...before].every((l) => this.columns.has(l));
    if (!same) this.events.emit({ type: 'layout-change' });
  }

  /**
   * Öffnet eine Datei, auf die der Nutzer aus der aktuellen heraus klickt, etwa über einen Link:
   * als nächste Spalte im Pfad, rechts neben der aktuellen. Steht sie schon im Pfad, bekommt sie
   * dort den Fokus. Nur für Klicks des Nutzers; Plugins öffnen über {@link openFile} wie immer.
   *
   * Mit Zusatztaste (`mode`), klassisch und ohne offene Datei wie {@link openFileOrSystem}.
   */
  async followFile(path: string, mode: LeafMode = false): Promise<WorkspaceLeaf | null> {
    const from = this.getMostRecentContentLeaf();
    const isStart = from !== null && (this.fileOf(from) !== null || isPage(from.model));
    if (mode !== false || !this.trailsEnabled || !isStart) {
      return this.openFileOrSystem(path, mode);
    }
    return (
      this.focusInTrail(from, (leaf) => this.fileOf(leaf) === path) ??
      this.openFileIn(path, () => this.leafOf(this.layout.leafAfter(from.model)))
    );
  }

  /**
   * Öffnet eine Datei, die der Nutzer von außerhalb wählt, etwa im Dateibaum oder in der Suche.
   * Steht sie im aktuellen Pfad, bekommt sie dort den Fokus, sonst beginnt mit ihr ein neuer.
   *
   * Mit Zusatztaste (`mode`) und klassisch wie {@link openFileOrSystem}.
   */
  async showFile(path: string, mode: LeafMode = false): Promise<WorkspaceLeaf | null> {
    if (mode !== false || !this.trailsEnabled) return this.openFileOrSystem(path, mode);
    const from = this.getMostRecentContentLeaf();
    return (
      (from && this.focusInTrail(from, (leaf) => this.fileOf(leaf) === path)) ??
      this.openFileIn(path, () => this.leafOf(this.layout.leafOutsideTrail()))
    );
  }

  /**
   * Zeigt die Seite eines Ordners, wie {@link showFile} eine Datei: Mit ihr beginnt ein neuer Pfad,
   * außer sie steht schon im aktuellen.
   */
  showFolder(path: string, mode: LeafMode = false): Promise<WorkspaceLeaf> {
    return this.showPage(folderPageState(path), (leaf) => this.folderOf(leaf) === path, mode);
  }

  /** Zeigt den Eingang; er steht im Pfad wie die Seite eines Ordners. */
  showInbox(mode: LeafMode = false): Promise<WorkspaceLeaf> {
    return this.showPageOfType(INBOX_VIEW_TYPE, mode);
  }

  /** Zeigt die Startansicht „Heute“, ebenfalls wie die Seite eines Ordners. */
  showToday(mode: LeafMode = false): Promise<WorkspaceLeaf> {
    return this.showPageOfType(TODAY_VIEW_TYPE, mode);
  }

  /** Zeigt die Karte, ebenfalls wie die Seite eines Ordners. */
  showMap(mode: LeafMode = false): Promise<WorkspaceLeaf> {
    return this.showPageOfType(MAP_VIEW_TYPE, mode);
  }

  /** Zeigt den Kalender, ebenfalls wie die Seite eines Ordners. */
  showCalendar(mode: LeafMode = false): Promise<WorkspaceLeaf> {
    return this.showPageOfType(CALENDAR_VIEW_TYPE, mode);
  }

  private showPageOfType(type: string, mode: LeafMode): Promise<WorkspaceLeaf> {
    return this.showPage({ type }, (leaf) => leaf.model.view.type === type, mode);
  }

  private async showPage(
    state: ViewState,
    isOpen: (leaf: WorkspaceLeaf) => boolean,
    mode: LeafMode,
  ): Promise<WorkspaceLeaf> {
    const inTrail = mode === false && this.trailsEnabled;
    const from = this.getMostRecentContentLeaf();
    const open = inTrail && from && this.focusInTrail(from, isOpen);
    if (open) return open;
    const leaf = inTrail ? this.leafOf(this.layout.leafOutsideTrail()) : this.getLeaf(mode);
    await leaf.setViewState(state);
    this.setActiveLeaf(leaf);
    return leaf;
  }

  /** Wechselt zur Spalte, die im Pfad von `from` schon zeigt, was gesucht ist. */
  private focusInTrail(
    from: WorkspaceLeaf,
    matches: (leaf: WorkspaceLeaf) => boolean,
  ): WorkspaceLeaf | null {
    const model = this.layout.trailOf(from.model).find((item) => matches(this.leafOf(item)));
    if (!model) return null;
    const leaf = this.leafOf(model);
    this.setActiveLeaf(leaf);
    return leaf;
  }

  /** Pfad der Datei eines Tabs, auch solange seine View noch lädt. */
  private fileOf(leaf: WorkspaceLeaf): string | null {
    const state = leaf.isAwaitingView ? leaf.model.view : leaf.getViewState();
    const file = state.state?.['file'];
    return typeof file === 'string' && file !== '' ? file : null;
  }

  private folderOf(leaf: WorkspaceLeaf): string | null {
    return folderOfState(leaf.isAwaitingView ? leaf.model.view : leaf.getViewState());
  }

  /**
   * Sorgt dafür, dass eine View in einer Seitenleiste existiert, etwa der Dateibaum, und liefert
   * ihren Tab. Gibt es den Typ schon irgendwo, bleibt es bei diesem Tab.
   */
  async ensureDockLeaf(side: 'left' | 'right', type: string): Promise<WorkspaceLeaf> {
    const existing = this.getLeavesOfType(type)[0];
    if (existing) return existing;
    const leaf = this.leafOf(this.layout.createDockLeaf(side, false));
    await leaf.setViewState({ type });
    return leaf;
  }

  /**
   * Lädt ein anderes Layout, etwa einen gespeicherten Arbeitsbereich: Alle Views schließen (und
   * speichern) zuerst, dann entstehen die neuen. So liest keine neue View eine Datei, bevor die
   * alte sie geschrieben hat. Wirft `LayoutParseError`, ohne etwas zu schließen.
   */
  replaceLayout(json: unknown): Promise<void> {
    const result = this.replacing.then(async () => {
      WorkspaceLayout.fromJSON(json);
      await Promise.all(
        [...this.leaves.values()].map((leaf) =>
          leaf.enqueue(() => this.closeView(leaf)).catch(this.onError),
        ),
      );
      if (this.disposed) return;
      this.layout.replace(json);
      await this.whenIdle();
    });
    this.replacing = result.catch(() => undefined);
    return result;
  }

  /** Titel oder Icon haben sich geändert: Tab-Kopf neu zeichnen und die Shell benachrichtigen. */
  notifyHeaderChange(leaf: WorkspaceLeaf): void {
    if (this.leaves.get(leaf.model) !== leaf) return;
    this.updateHeader(leaf, true);
    this.events.emit({ type: 'header-change', leaf });
  }

  /** Layout samt aktuellem Zustand jeder View, zum Speichern in `.mycel/workspace.json`. */
  serialize(): LayoutJson {
    // Direkt ins Modell, ohne `setViewState`: Speichern darf keine View neu öffnen.
    for (const [model, leaf] of this.leaves) model.view = leaf.getViewState();
    return this.layout.toJSON();
  }

  /** Unveränderliche Sicht auf das Layout für die Angular-Shell. */
  snapshot(): WorkspaceSnapshot {
    const active = this.layout.activeLeaf;
    const leaf = (model: LayoutLeaf): LeafSnapshot => {
      const runtime = this.leafOf(model);
      return {
        id: model.id,
        ...this.titleAndIcon(runtime, runtime.view),
        viewType: model.view.type,
        pinned: model.view.pinned === true,
        active: model === active,
      };
    };
    const trail = (tabs: LayoutTabs): TrailSnapshot | null => {
      const members = tabs.currentLeaf ? this.layout.trailOf(tabs.currentLeaf) : [];
      const open = members.filter((item) => this.columns.has(item));
      if (members.length < 2 || open.length === 0) return null;
      const first = members.indexOf(open[0]!);
      return {
        before: members.slice(0, first).map(leaf),
        columns: open.map((item) => item.id),
        after: members.slice(first + open.length).map(leaf),
      };
    };
    const node = (item: LayoutSplit | LayoutTabs): SplitSnapshot | TabsSnapshot =>
      item instanceof LayoutTabs
        ? {
            kind: 'tabs',
            id: item.id,
            size: item.size,
            current: item.currentLeaf?.id ?? null,
            leaves: item.children.map(leaf),
            trail: trail(item),
          }
        : {
            kind: 'split',
            id: item.id,
            size: item.size,
            direction: item.direction,
            children: item.children.map(node),
          };
    const dock = (item: LayoutDock): DockSnapshot => ({
      id: item.id,
      side: item.side,
      collapsed: item.collapsed,
      size: item.size,
      children: item.children.map(node),
    });
    const window = (item: LayoutWindow): WindowSnapshot => ({
      id: item.id,
      bounds: item.bounds,
      root: node(item) as SplitSnapshot,
    });
    return {
      main: node(this.layout.main) as SplitSnapshot,
      left: dock(this.layout.left),
      right: dock(this.layout.right),
      windows: this.layout.floating.map(window),
      activeLeafId: active?.id ?? null,
      activeFile: this.getActiveFile(),
    };
  }

  /** Schließt alle Views; danach ist der Workspace nicht mehr zu gebrauchen. */
  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const unsubscribe of this.subscriptions) unsubscribe();
    const leaves = this.openLeaves();
    this.leaves.clear();
    this.looseLeaves.clear();
    await Promise.all(leaves.map((leaf) => this.closeView(leaf)));
  }

  private tabsById(id: string): LayoutTabs {
    const tabs = this.layout.findNode(id);
    if (!(tabs instanceof LayoutTabs)) throw new Error(t('errors.tabGroupMissing', { id }));
    return tabs;
  }

  private leafOf(model: LayoutLeaf): WorkspaceLeaf {
    const leaf = this.leaves.get(model);
    if (!leaf) throw new Error(t('errors.tabUnknown', { id: model.id }));
    return leaf;
  }

  private addLeaf(model: LayoutLeaf): void {
    // Ein freier Tab, der ins Layout zurückkehrt, bringt seine View mit.
    if (this.leaves.has(model)) return;
    const leaf = this.createRuntimeLeaf(model);
    this.leaves.set(model, leaf);
    void this.mount(leaf, model.view).catch(this.onError);
  }

  private createRuntimeLeaf(model: LayoutLeaf): WorkspaceLeaf {
    const leaf = new WorkspaceLeaf(this, model, this.document, this.icons);
    leaf.containerEl.addEventListener('pointerdown', () => {
      if (this.leaves.get(model) === leaf && this.layout.activeLeaf !== model) {
        this.layout.setActiveLeaf(model);
      }
    });
    return leaf;
  }

  private removeLeaf(model: LayoutLeaf): void {
    const leaf = this.leaves.get(model);
    if (!leaf) return;
    this.leaves.delete(model);
    this.discard(leaf);
  }

  private discard(leaf: WorkspaceLeaf): void {
    leaf.containerEl.remove();
    leaf.tabHeader.el.remove();
    void this.closeView(leaf).catch(this.onError);
  }

  /** Zeigt einen View-Zustand an: gleicher Typ behält die View, anderer Typ ersetzt sie. */
  private mount(leaf: WorkspaceLeaf, state: ViewState, force = false): Promise<void> {
    return leaf.enqueue(async () => {
      if (!this.isOpen(leaf)) return;
      const current = leaf.view;
      const reusable =
        !force &&
        current !== null &&
        current.getViewType() === state.type &&
        !(current instanceof MissingView);

      if (!reusable) {
        const view = this.createView(leaf, state.type);
        await this.closeView(leaf);
        leaf.setView(view);
        leaf.containerEl.replaceChildren(view.containerEl);
        await view.open();
      }
      await leaf.view?.setState(state.state ?? {});
      // Freie Tabs haben keinen Kopf, und niemand soll sie in Ereignissen als Tab vorfinden.
      if (this.looseLeaves.has(leaf)) return;
      this.updateHeader(leaf);
      this.events.emit({ type: 'view-change', leaf });
      this.events.emit({ type: 'layout-change' });
    });
  }

  private createView(leaf: WorkspaceLeaf, type: string): WorkspaceView {
    if (type === EMPTY_VIEW_TYPE) return new EmptyView(leaf, () => this.emptyContent);
    const factory = this.views.get(type);
    if (!factory) return new MissingView(leaf, type);
    try {
      return factory(leaf);
    } catch (error) {
      this.onError(error);
      return new MissingView(leaf, type);
    }
  }

  private async closeView(leaf: WorkspaceLeaf): Promise<void> {
    const view = leaf.view;
    if (!view) return;
    leaf.setView(null);
    await view.close();
  }

  /** Ein View-Typ hat sich an- oder abgemeldet: betroffene Tabs neu öffnen, Zustand behalten. */
  private remountType(type: string): void {
    const registered = this.views.get(type) !== null;
    for (const leaf of this.openLeaves()) {
      const { model, view } = leaf;
      if (model.view.type !== type) continue;
      // Ein Plugin kann seine View schon geöffnet haben, bevor der Typ als angemeldet gilt.
      if (registered && view?.getViewType() === type && !(view instanceof MissingView)) continue;
      model.view = leaf.getViewState();
      void this.mount(leaf, model.view, true).catch(this.onError);
    }
  }

  private updateLeafClasses(): void {
    this.updateColumns();
    const active = this.layout.activeLeaf;
    for (const [model, leaf] of this.leaves) {
      leaf.containerEl.classList.toggle('mod-active', model === active);
      leaf.containerEl.hidden = !this.isShown(model);
      this.updateHeader(leaf);
    }
  }

  /** Ob ein Tab zu sehen ist: als sichtbarer Tab seiner Gruppe oder als Spalte neben ihm. */
  private isShown(model: LayoutLeaf): boolean {
    const { currentLeaf } = model.parent;
    if (currentLeaf === model) return true;
    return this.columns.has(model) && currentLeaf !== null && currentLeaf.trail === model.trail;
  }

  private trailRole(model: LayoutLeaf): 'column' | 'strip' | null {
    if (this.layout.trailOf(model).length < 2) return null;
    if (this.isShown(model)) return 'column';
    return this.columns.has(model) ? null : 'strip';
  }

  /**
   * Bestimmt je Pfad die offenen Spalten, auch für Pfade, die gerade kein Tab zeigt: Deren
   * Tab-Leiste soll beim Zurückwechseln nicht springen.
   */
  private updateColumns(): void {
    const columns = new Set<LayoutLeaf>();
    const seen = new Set<string>();
    if (this.layout.trailsEnabled) {
      for (const model of this.leaves.keys()) {
        const { trail, parent } = model;
        if (trail === null || seen.has(trail)) continue;
        seen.add(trail);
        const members = this.layout.trailOf(model);
        if (members.length < 2) continue;
        const current = parent.currentLeaf;
        const focused =
          current && members.includes(current) ? current : this.layout.mostRecentOf(members);
        // Eine Seite steht allein; ist sie nicht dran, teilen sich die Dateien die Spalten.
        if (focused && isPage(focused)) {
          columns.add(focused);
          continue;
        }
        const files = members.filter((item) => !isPage(item));
        const width = this.tabsWidths.get(parent) ?? Infinity;
        const fitting = Math.min(columnsFitting(width, members.length), files.length);
        const previous = this.firstColumns.get(trail);
        const first = firstColumn(
          files.length,
          fitting,
          focused ? files.indexOf(focused) : files.length - 1,
          previous ? files.indexOf(previous) : -1,
        );
        this.firstColumns.set(trail, files[first]!);
        for (const item of files.slice(first, first + fitting)) columns.add(item);
      }
    }
    for (const trail of this.firstColumns.keys()) {
      if (!seen.has(trail)) this.firstColumns.delete(trail);
    }
    this.columns = columns;
  }

  private updateHeader(leaf: WorkspaceLeaf, redraw = false): void {
    if (!this.leaves.has(leaf.model)) return;
    const { model, view } = leaf;
    leaf.tabHeader.update(
      {
        ...this.titleAndIcon(leaf, view),
        viewType: model.view.type,
        pinned: model.view.pinned === true,
        current: model.parent.currentLeaf === model,
        trail: this.trailRole(model),
        active: this.layout.activeLeaf === model,
      },
      redraw,
    );
  }

  /** Titel und Icon fragen Views von Plugins selbst ab; wirft eine, bleibt der Kopf leer. */
  private titleAndIcon(
    leaf: WorkspaceLeaf,
    view: WorkspaceView | null,
  ): { title: string; icon: string } {
    try {
      return { title: leaf.getDisplayText(), icon: view?.getIcon() ?? 'file' };
    } catch (error) {
      this.onError(error);
      return { title: '', icon: 'file' };
    }
  }
}
