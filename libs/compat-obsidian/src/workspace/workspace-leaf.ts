import type { WorkspaceLeaf as LeafRuntime, WorkspaceView } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import type { App } from '../api/app';
import type { TFile } from '../vault/files';
import { internalViewOf } from './internal-view';
import { setLeafContext } from './leaf-context';
import type { View } from './view';
import { removeFromLooseSplit, WorkspaceItem, type WorkspaceContainer } from './workspace-items';
import { hostOf, pluginViewOf } from './view-host';

/** Zustand eines Tabs, wie `ViewState` in `obsidian.d.ts`. */
export interface ViewState {
  type: string;
  state?: Record<string, unknown>;
  active?: boolean;
  pinned?: boolean;
  group?: WorkspaceLeaf;
}

/** Optionen für `openFile`, wie `OpenViewState` in `obsidian.d.ts`. */
export interface OpenViewState {
  state?: Record<string, unknown>;
  eState?: Record<string, unknown>;
  active?: boolean;
  group?: WorkspaceLeaf;
}

/** Was der Tab vom Workspace braucht; der Workspace selbst bleibt so ohne Kreisimport. */
export interface LeafOwner {
  readonly app: App;
  setActiveLeaf(leaf: WorkspaceLeaf): void;
  viewTypeForExtension(extension: string): string | null;
  /** Wartet auf die Metadaten einer Notiz, falls sie noch fehlen; sonst `null`. */
  pendingMetadata(file: TFile): Promise<void> | null;
  /** Wurzel des Tabs im Workspace-Baum: Hauptbereich, Seitenleiste oder eigenes Fenster. */
  rootOf(leaf: LeafRuntime): WorkspaceItem;
  containerOf(leaf: LeafRuntime): WorkspaceContainer;
  /** Zeigt eine View, die ein Plugin selbst erzeugt hat. */
  openView(leaf: LeafRuntime, view: View): Promise<void>;
}

/** Platzhalter, solange der Tab noch keine View hat; Plugins erwarten immer eine. */
function pendingView(leaf: LeafRuntime): WorkspaceView {
  const containerEl = leaf.containerEl.ownerDocument.createElement('div');
  containerEl.className = 'workspace-leaf-content';
  return {
    containerEl,
    getViewType: () => leaf.getViewState().type,
    getDisplayText: () => '',
    getIcon: () => 'file',
    getState: () => ({ ...(leaf.getViewState().state ?? {}) }),
    setState: async () => undefined,
    open: async () => undefined,
    close: async () => undefined,
  };
}

/**
 * Ein Tab, wie Plugins ihn sehen (Bauplan 6.2, Stufe 1): dünne Hülle um den Tab aus API v2.
 * Für jeden Tab gibt es genau eine Hülle; `view` ist die Plugin-View oder eine Hülle um die
 * eigene View von Mycel.
 */
/** Gruppen je Tab; außerhalb der Klasse, damit `group` nur über `setGroup` wechselt. */
const groups = new WeakMap<WorkspaceLeaf, string>();

export class WorkspaceLeaf extends WorkspaceItem {
  readonly #leaf: LeafRuntime;
  readonly #owner: LeafOwner;
  #pending: WorkspaceView | null = null;

  /**
   * Der Workspace hüllt seine Tabs mit `(tab, owner)` ein. Plugins erzeugen inoffiziell (Stufe 3)
   * mit `new WorkspaceLeaf(app)` einen freien Tab außerhalb des Layouts.
   */
  constructor(source: LeafRuntime | App, owner?: LeafOwner) {
    super();
    const bound = owner
      ? { runtime: source as LeafRuntime, owner }
      : (source as App).workspace.adoptLooseLeaf(this);
    this.#leaf = bound.runtime;
    this.#owner = bound.owner;
    setLeafContext(this, this.#owner.app, this.#leaf);
  }

  getRoot(): WorkspaceItem {
    return this.#owner.rootOf(this.#leaf);
  }

  getContainer(): WorkspaceContainer {
    return this.#owner.containerOf(this.#leaf);
  }

  /** Inoffiziell, aber verbreitet (Bauplan 6.2, Stufe 3). */
  get id(): string {
    return this.#leaf.id;
  }

  /** Inoffiziell (Stufe 3): `.workspace-leaf` des Tabs. */
  get containerEl(): HTMLElement {
    return this.#leaf.containerEl;
  }

  get view(): View {
    const view = this.#leaf.view;
    if (!view) {
      this.#pending ??= pendingView(this.#leaf);
      return internalViewOf(this, this.#pending);
    }
    return pluginViewOf(view) ?? internalViewOf(this, view);
  }

  /**
   * Inoffiziell (Stufe 3): ob der Tab gerade zu sehen ist, also offen, vorne in seiner Gruppe und
   * nicht in einer eingeklappten Seitenleiste. Plugins sparen sich damit Arbeit für verdeckte Tabs.
   */
  isVisible(): boolean {
    const { containerEl } = this.#leaf;
    if (!this.#leaf.workspace.isOpen(this.#leaf) || !containerEl.isConnected) return false;
    // Ohne `checkVisibility` (ältere Umgebungen, Tests) genügt, dass nichts darüber verborgen ist.
    return typeof containerEl.checkVisibility === 'function'
      ? containerEl.checkVisibility()
      : containerEl.closest('[hidden]') === null;
  }

  /** Inoffiziell (Stufe 3): `.workspace-tab-header` des Tabs. */
  get tabHeaderEl(): HTMLElement {
    return this.#leaf.tabHeader.el;
  }

  /** Inoffiziell (Stufe 3): das Icon im Tab-Kopf. */
  get tabHeaderInnerIconEl(): HTMLElement {
    return this.#leaf.tabHeader.iconEl;
  }

  /** Inoffiziell (Stufe 3): der Titel im Tab-Kopf. */
  get tabHeaderInnerTitleEl(): HTMLElement {
    return this.#leaf.tabHeader.titleEl;
  }

  /** Inoffiziell (Stufe 3): Zeichen hinter dem Titel, etwa „angeheftet“. */
  get tabHeaderStatusContainerEl(): HTMLElement {
    return this.#leaf.tabHeader.statusEl;
  }

  getViewState(): ViewState {
    const { type, state, pinned } = this.#leaf.getViewState();
    return {
      type,
      ...(state ? { state: { ...state } } : {}),
      ...(pinned ? { pinned } : {}),
    };
  }

  async setViewState(viewState: ViewState, eState?: unknown): Promise<void> {
    // Plugins halten Tabs über das Schließen hinaus fest (Markmind setzt beim Entladen noch den
    // Zustand); ein geschlossener Tab nimmt nichts mehr an, statt zu werfen.
    if (!this.#leaf.workspace.isOpen(this.#leaf)) return;
    await this.#leaf.setViewState({
      type: viewState.type,
      ...(viewState.state ? { state: viewState.state } : {}),
      ...(viewState.pinned === undefined ? {} : { pinned: viewState.pinned }),
    });
    // Manche Views schließen ihren Tab schon beim Setzen des Zustands wieder (Copilot).
    if (viewState.active && this.#leaf.workspace.isOpen(this.#leaf)) {
      this.#owner.setActiveLeaf(this);
      this.#revealAfterInput();
    }
    if (eState && this.#leaf.workspace.isOpen(this.#leaf)) this.setEphemeralState(eState);
  }

  /**
   * Klappt die Seitenleiste auf, wenn der Nutzer den Tab gerade verlangt hat. Copilot ruft nach dem
   * Klick auf sein Symbol kein `revealLeaf`; der Chat bliebe sonst unsichtbar. Beim Start gibt es
   * keine Eingabe, dann bleibt die Leiste zu.
   */
  #revealAfterInput(): void {
    const { workspace, model, containerEl } = this.#leaf;
    if (!containerEl.ownerDocument.defaultView?.navigator.userActivation?.isActive) return;
    const side = workspace.layout.sideOf(model);
    if (side === 'left' || side === 'right') workspace.revealLeaf(this.#leaf);
  }

  /** Öffnet eine Datei in diesem Tab mit der View, die für ihre Endung registriert ist. */
  async openFile(file: TFile, openState: OpenViewState = {}): Promise<void> {
    const type = this.#owner.viewTypeForExtension(file.extension);
    if (!type) {
      throw new Error(t('errors.noViewFor', { extension: file.extension }));
    }
    // Plugins entscheiden beim Öffnen am Frontmatter, welche View sie zeigen (Excalidraw); eine
    // eben angelegte Notiz muss dafür schon im Index stehen.
    const pending = this.#owner.pendingMetadata(file);
    if (pending) await pending;
    await this.setViewState(
      {
        type,
        state: { ...openState.state, file: file.path },
        active: openState.active ?? true,
      },
      openState.eState,
    );
  }

  /**
   * Zeigt eine selbst erzeugte View in diesem Tab statt über ihren registrierten Typ (Mind Map).
   * Beim nächsten Start stellt Mycel sie über `getViewType()` wieder her.
   */
  async open(view: View): Promise<View> {
    await this.#owner.openView(this.#leaf, view);
    return view;
  }

  /** Inoffiziell (Stufe 3): Breite und Höhe des Tabs. */
  get width(): number {
    return this.#leaf.containerEl.clientWidth;
  }

  get height(): number {
    return this.#leaf.containerEl.clientHeight;
  }

  /**
   * Ob die View noch nicht da ist. Mycel lädt Tabs nicht erst beim Ansehen, aber zwischen dem
   * Anlegen des Tabs und seiner View vergeht ein Moment; Plugins, die nach der ersten echten Notiz
   * suchen, warten dann auf das nächste `layout-change` (Media Extended).
   */
  get isDeferred(): boolean {
    return this.#leaf.isAwaitingView;
  }

  /** Wartet, bis die View da ist; angestoßen ist sie immer schon. */
  async loadIfDeferred(): Promise<void> {
    await this.#leaf.whenIdle();
  }

  getEphemeralState(): Record<string, unknown> {
    return this.view.getEphemeralState();
  }

  setEphemeralState(state: unknown): void {
    this.view.setEphemeralState(state);
  }

  /**
   * Die verknüpfte Gruppe des Tabs (`setGroup`), `null` ohne. Mycel merkt sie sich für
   * `getGroupLeaves` und meldet `group-change`; Tabs einer Gruppe folgen einander noch nicht, und
   * über einen Neustart hält die Gruppe nicht.
   */
  get group(): string | null {
    return groups.get(this) ?? null;
  }

  setGroup(group: string | null): void {
    if (this.group === (group ?? null)) return;
    if (group) groups.set(this, group);
    else groups.delete(this);
    this.trigger('group-change', group);
  }

  /** Nimmt den Tab in die Gruppe von `other` auf; hat `other` keine, entsteht eine neue. */
  setGroupMember(other: WorkspaceLeaf): void {
    if (!other.group) other.setGroup(`gruppe-${Math.random().toString(36).slice(2, 10)}`);
    this.setGroup(other.group);
  }

  togglePinned(): void {
    this.setPinned(!this.#leaf.model.view.pinned);
  }

  setPinned(pinned: boolean): void {
    if (Boolean(this.#leaf.model.view.pinned) === pinned) return;
    this.#leaf.setPinned(pinned);
    this.trigger('pinned-change', pinned);
  }

  detach(): void {
    removeFromLooseSplit(this);
    this.#leaf.detach();
  }

  getIcon(): string {
    return this.#leaf.view?.getIcon() ?? 'file';
  }

  getDisplayText(): string {
    return this.#leaf.getDisplayText();
  }

  onResize(): void {
    this.view.onResize();
  }

  /**
   * Inoffiziell (Stufe 3): die View neu aufbauen, etwa nachdem ein Plugin ihre Klasse verändert
   * hat. Der Zustand des Tabs bleibt.
   */
  async rebuildView(): Promise<void> {
    const state = this.getViewState();
    await this.setViewState({ type: 'empty' });
    await this.setViewState(state);
  }

  /** Inoffiziell (Stufe 3): Titel und Icon neu zeichnen. */
  updateHeader(): void {
    const view = pluginViewOf(this.#leaf.view);
    const host = view && hostOf(view);
    if (host) host.refreshHeader();
    else this.#leaf.updateHeader();
  }
}
