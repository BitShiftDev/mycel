import { t } from '@mycel/i18n';
import type {
  LayoutLeaf,
  LayoutSplit,
  LayoutTabs,
  LayoutWindow,
  SplitDirection,
  WorkspaceLayout,
} from '@mycel/api-v2';
import { Component } from '../api/component';
import { Events } from '../api/events';
import { notSupported } from '../api/not-supported';

/**
 * Knoten des Workspace-Baums, wie `obsidian.d.ts` sie deklariert (Bauplan 6.2, Stufe 2). Plugins
 * nutzen sie vor allem für zwei Fragen: Liegt ein Tab in einer Seitenleiste
 * (`leaf.getRoot() === workspace.leftSplit`)? In welchem Fenster liegt er
 * (`leaf.getContainer().doc`)? Dazu Ein- und Ausklappen der Seitenleisten.
 *
 * Der Baum ist eine Sicht auf das Layout-Modell: `children` und `parent` lesen bei jedem Zugriff
 * den aktuellen Stand, die Hüllen je Knoten bleiben dieselben. Umbauen lässt sich das Layout
 * darüber nur in Tab-Gruppen (`insertChild` und Verwandte an {@link WorkspaceTabs}) und in freien
 * Teilungen; das Element innerer Teilungen hängt nirgends, die Oberfläche zeichnet Angular (Bauplan 4.1). Dazu kommen
 * freie Teilungen, die Plugins selbst erzeugen und in ihr DOM hängen.
 */
export abstract class WorkspaceItem extends Events {
  /** Die Wurzel, in der der Knoten hängt: Hauptbereich, Seitenleiste oder eigenes Fenster. */
  abstract getRoot(): WorkspaceItem;

  /** Der Bereich mit Fenster und Dokument, in dem der Knoten hängt. */
  abstract getContainer(): WorkspaceContainer;

  /**
   * Der direkte Elternknoten; die Wurzeln (Hauptbereich, Seitenleisten, Fenster) haben keinen.
   * Zuweisen merkt sich den Wert nur für diese Hülle, das Layout bleibt unberührt.
   */
  get parent(): WorkspaceParent {
    if (overriddenParents.has(this)) return overriddenParents.get(this)!;
    const loose = parents.get(this);
    if (loose) return loose;
    const binding = bindings.get(this);
    return (binding?.tree.parentOf(binding.node) ?? null) as WorkspaceParent;
  }

  set parent(value: WorkspaceParent) {
    overriddenParents.set(this, value);
  }

  /** Inoffiziell (Bauplan 6.2, Stufe 3): {@link parent} unter altem Namen (Hover Editor, PDF++). */
  get parentSplit(): WorkspaceParent {
    return this.parent;
  }
}

export abstract class WorkspaceParent extends WorkspaceItem {
  /** Die Kinder: Tabs bei Tab-Gruppen, Teilungen und Tab-Gruppen sonst, Fenster beim Floating. */
  abstract get children(): WorkspaceItem[];
}

/** Was der Workspace dem Baum aus dem Layout-Modell beisteuert. */
export interface LayoutTree {
  /** Die Hüllen der Kinder: Tabs bei Tab-Gruppen, Teilungen und Tab-Gruppen sonst. */
  childrenOf(node: LayoutSplit | LayoutTabs): WorkspaceItem[];
  /** Die Hülle des Elternknotens; `null` bei Wurzeln und Tabs, die nicht im Layout hängen. */
  parentOf(node: LayoutSplit | LayoutTabs | LayoutLeaf): WorkspaceParent | null;
  /** Löst einen Tab aus dem Layout; seine View läuft weiter. */
  release(item: WorkspaceItem): void;
  /** Hängt einen Tab in eine Tab-Gruppe, einen freien wie einen aus einer anderen Gruppe. */
  insert(item: WorkspaceItem, tabs: LayoutTabs, index: number): void;
}

interface Binding {
  readonly node: LayoutSplit | LayoutTabs | LayoutLeaf;
  readonly tree: LayoutTree;
}

/** Welcher Knoten des Layout-Modells hinter einer Hülle steckt. */
const bindings = new WeakMap<WorkspaceItem, Binding>();
const overriddenParents = new WeakMap<WorkspaceItem, WorkspaceParent>();

/** Verbindet eine Hülle mit ihrem Knoten im Layout-Modell. */
export function bindToLayout(
  item: WorkspaceItem,
  node: LayoutSplit | LayoutTabs | LayoutLeaf,
  tree: LayoutTree,
): void {
  bindings.set(item, { node, tree });
}

/** Der Knoten des Layout-Modells hinter einer Hülle; `null` für freie Teilungen. */
export function layoutNodeOf(item: WorkspaceItem): LayoutSplit | LayoutTabs | LayoutLeaf | null {
  return bindings.get(item)?.node ?? null;
}

/** Was eine freie Teilung vom Workspace braucht. */
export interface SplitHost {
  createSplitElement(direction: SplitDirection): HTMLElement;
}

/** In welcher freien Teilung ein Knoten hängt. */
const parents = new WeakMap<WorkspaceItem, WorkspaceSplit>();

const looseChildrenOf = new WeakMap<WorkspaceSplit, WorkspaceItem[] | null>();

/** Ob die Teilung ein Plugin selbst erzeugt hat und es nicht die des Layouts ist. */
export function isLooseSplit(split: WorkspaceSplit): boolean {
  return looseChildrenOf.get(split) != null;
}

/** Löst einen Knoten aus der freien Teilung, in der er hängt, falls er in einer hängt. */
export function removeFromLooseSplit(item: WorkspaceItem): void {
  parents.get(item)?.removeChild(item);
}

/**
 * Eine Teilung. Die des Layouts sind nur Hüllen. Inoffiziell (Bauplan 6.2, Stufe 3) erzeugen
 * Plugins mit `new WorkspaceSplit(app.workspace, 'vertical')` freie Teilungen, füllen sie mit
 * freien Tabs und hängen `containerEl` selbst ein (Excalidraw).
 */
export class WorkspaceSplit extends WorkspaceParent {
  readonly #containerEl: HTMLElement;
  /** Nur bei freien Teilungen; die des Layouts folgen dem Modell. */
  readonly #loose: WorkspaceItem[] | null;

  constructor(source: HTMLElement | SplitHost, direction: SplitDirection = 'vertical') {
    super();
    if ('createSplitElement' in source) {
      this.#containerEl = source.createSplitElement(direction);
      this.#loose = [];
    } else {
      this.#containerEl = source;
      this.#loose = null;
    }
    looseChildrenOf.set(this, this.#loose);
  }

  get containerEl(): HTMLElement {
    return this.#containerEl;
  }

  /** Bei freien Teilungen die eingehängten Knoten, sonst die Kinder im Layout. */
  get children(): WorkspaceItem[] {
    if (this.#loose) return this.#loose;
    const binding = bindings.get(this);
    return binding && binding.node.type !== 'leaf' ? binding.tree.childrenOf(binding.node) : [];
  }

  insertChild(index: number, child: WorkspaceItem): void {
    const children = this.#looseChildren('insertChild');
    removeFromLooseSplit(child);
    const at = index < 0 ? children.length : Math.min(index, children.length);
    const element = (child as { readonly containerEl?: HTMLElement }).containerEl;
    if (element) this.containerEl.insertBefore(element, this.containerEl.children[at] ?? null);
    children.splice(at, 0, child);
    parents.set(child, this);
  }

  removeChild(child: WorkspaceItem): void {
    const children = this.#looseChildren('removeChild');
    const index = children.indexOf(child);
    if (index < 0) return;
    children.splice(index, 1);
    parents.delete(child);
    (child as { readonly containerEl?: HTMLElement }).containerEl?.remove();
  }

  replaceChild(index: number, child: WorkspaceItem): void {
    const previous = this.#looseChildren('replaceChild')[index];
    if (previous) this.removeChild(previous);
    this.insertChild(index, child);
  }

  #looseChildren(method: string): WorkspaceItem[] {
    return (
      this.#loose ??
      notSupported(t('pluginErrors.inLayoutSplits', { symbol: `WorkspaceSplit.${method}` }))
    );
  }

  getRoot(): WorkspaceItem {
    return this.parent?.getRoot() ?? this;
  }

  getContainer(): WorkspaceContainer {
    const root = this.getRoot();
    if (root === this) throw new Error(t('pluginErrors.splitWithoutWindow'));
    return root.getContainer();
  }
}

/** Eine Tab-Gruppe im Layout; Plugins sehen sie über `leaf.parent`. */
export class WorkspaceTabs extends WorkspaceParent {
  /** Inoffiziell (Stufe 3): Kennung aus dem Layout; Vertical Tabs ordnet danach seine Gruppen. */
  get id(): string {
    return layoutNodeOf(this)?.id ?? '';
  }

  #detachedEl: HTMLElement | null = null;

  /**
   * Das Element der Tab-Gruppe, `.workspace-tabs`; ein loses, solange Angular sie nicht
   * gezeichnet hat. Plugins lesen daran Klassen wie `mod-stacked` (Continuous Mode).
   */
  get containerEl(): HTMLElement {
    for (const child of this.children) {
      const { containerEl } = child as { readonly containerEl?: HTMLElement };
      const tabsEl = containerEl?.closest<HTMLElement>('.workspace-tabs');
      if (tabsEl) return tabsEl;
    }
    if (!this.#detachedEl) {
      this.#detachedEl = this.getContainer().doc.createElement('div');
      this.#detachedEl.className = 'workspace-tabs';
    }
    return this.#detachedEl;
  }

  /** Die Tabs der Gruppe in Reihenfolge der Tab-Köpfe. */
  get children(): WorkspaceItem[] {
    const binding = bindings.get(this);
    return binding?.node.type === 'tabs' ? binding.tree.childrenOf(binding.node) : [];
  }

  /**
   * Inoffiziell (Stufe 3): hängt einen Tab an die Stelle `index`, mit -1 ans Ende. Hover Editor
   * holt damit ein schwebendes Fenster zurück in den Arbeitsbereich.
   */
  insertChild(index: number, child: WorkspaceItem): void {
    const binding = bindings.get(this);
    if (binding?.node.type !== 'tabs') return;
    removeFromLooseSplit(child);
    const at = index < 0 ? binding.node.children.length : index;
    binding.tree.insert(child, binding.node, at);
  }

  /** Inoffiziell (Stufe 3): nimmt einen Tab aus der Gruppe, ohne ihn zu schließen. */
  removeChild(child: WorkspaceItem): void {
    if (this.children.includes(child)) bindings.get(this)?.tree.release(child);
  }

  /** Inoffiziell (Stufe 3): gestapelte Tabs gibt es in Mycel nicht (Commander, Quiet Outline). */
  get isStacked(): boolean {
    return false;
  }

  /** Inoffiziell (Stufe 3): Index des gezeigten Tabs. */
  get currentTab(): number {
    const binding = bindings.get(this);
    return binding?.node.type === 'tabs' ? binding.node.current : 0;
  }

  getRoot(): WorkspaceItem {
    return this.parent?.getRoot() ?? this;
  }

  getContainer(): WorkspaceContainer {
    const root = this.getRoot();
    if (root === this) throw new Error(t('pluginErrors.tabsWithoutWindow'));
    return root.getContainer();
  }
}

/** Ein Bereich mit eigenem Fenster und Dokument: der Hauptbereich oder ein eigenes Fenster. */
export abstract class WorkspaceContainer extends WorkspaceSplit {
  #component: Component | null = null;

  /** Inoffiziell (Stufe 3): woran Plugins hängen, was nur in diesem Fenster lebt (Pane Relief). */
  get component(): Component {
    if (!this.#component) {
      this.#component = new Component();
      this.#component.load();
    }
    return this.#component;
  }

  abstract get win(): Window;
  abstract get doc(): Document;

  override getContainer(): WorkspaceContainer {
    return this;
  }
}

/** Der Hauptbereich im Hauptfenster (`workspace.rootSplit`). */
export class WorkspaceRoot extends WorkspaceContainer {
  constructor(
    workspaceEl: HTMLElement,
    readonly doc: Document,
  ) {
    super(workspaceEl);
  }

  /**
   * Der Bereich zwischen den Seitenleisten, `.workspace-split.mod-root`. Claudian prüft die Klassen,
   * bevor es seinen Chat über die Notizen legt. Jedes Mal gesucht, weil ihn die Oberfläche zeichnet.
   */
  override get containerEl(): HTMLElement {
    const workspaceEl = super.containerEl;
    return workspaceEl.querySelector<HTMLElement>(':scope > .mod-root') ?? workspaceEl;
  }

  get win(): Window {
    return this.doc.defaultView ?? window;
  }
}

/** Ein eigenes Fenster (Popout); in `workspace.floatingSplit.children`. */
export class WorkspaceWindow extends WorkspaceContainer {
  readonly #documentOf: () => Document;

  constructor(
    readonly model: LayoutWindow,
    documentOf: () => Document,
  ) {
    super(documentOf().createElement('div'));
    this.#documentOf = documentOf;
  }

  get doc(): Document {
    return this.#documentOf();
  }

  get win(): Window {
    return this.doc.defaultView ?? window;
  }
}

/** Eine Seitenleiste (`workspace.leftSplit`, `workspace.rightSplit`). */
export class WorkspaceSidedock extends WorkspaceSplit {
  readonly #layout: WorkspaceLayout;
  readonly #side: 'left' | 'right';
  readonly #root: WorkspaceRoot;

  constructor(layout: WorkspaceLayout, side: 'left' | 'right', root: WorkspaceRoot) {
    super(root.doc.createElement('div'));
    this.#layout = layout;
    this.#side = side;
    this.#root = root;
  }

  get collapsed(): boolean {
    return (this.#side === 'left' ? this.#layout.left : this.#layout.right).collapsed;
  }

  collapse(): void {
    this.#layout.setDockCollapsed(this.#side, true);
  }

  expand(): void {
    this.#layout.setDockCollapsed(this.#side, false);
  }

  toggle(): void {
    this.#layout.setDockCollapsed(this.#side, !this.collapsed);
  }

  override getContainer(): WorkspaceContainer {
    return this.#root;
  }
}

/** Alle eigenen Fenster (`workspace.floatingSplit`). */
export class WorkspaceFloating extends WorkspaceParent {
  readonly #children: () => WorkspaceWindow[];
  readonly #root: WorkspaceRoot;

  constructor(children: () => WorkspaceWindow[], root: WorkspaceRoot) {
    super();
    this.#children = children;
    this.#root = root;
  }

  get children(): WorkspaceWindow[] {
    return this.#children();
  }

  getRoot(): WorkspaceItem {
    return this;
  }

  getContainer(): WorkspaceContainer {
    return this.#root;
  }
}
