import { Emitter, type Unsubscribe } from '../events/emitter';
import {
  DEFAULT_DOCK_SIZE,
  EMPTY_VIEW_TYPE,
  LayoutDock,
  LayoutLeaf,
  LayoutSplit,
  LayoutTabs,
  type LayoutRootSide,
  type SplitDirection,
  type ViewState,
} from './layout-nodes';
import { parseLayout, type LayoutJson, type ParsedLayout } from './layout-json';

/** Änderung am Layout. Nach jeder Operation folgt genau ein `changed`. */
export type LayoutEvent =
  | { readonly type: 'leaf-added'; readonly leaf: LayoutLeaf }
  | { readonly type: 'leaf-removed'; readonly leaf: LayoutLeaf }
  | { readonly type: 'view-changed'; readonly leaf: LayoutLeaf }
  | { readonly type: 'active-leaf-changed'; readonly leaf: LayoutLeaf | null }
  | { readonly type: 'changed' };

/** Wo `getLeaf()` einen Tab hernimmt; Namen wie `PaneType` in `obsidian.d.ts`. */
export type LeafMode = boolean | 'tab' | 'split' | 'window';

export interface WorkspaceLayoutOptions {
  /** Erzeugt IDs für neue Knoten; austauschbar für Tests. */
  readonly createId?: () => string;
  readonly onListenerError?: (error: unknown) => void;
}

const MIN_DOCK_SIZE = 160;
const MAX_DOCK_SIZE = 900;

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Das Layout-Modell des Workspace (Bauplan 5, P1: Tabs, Splits, Seitenleisten): ein Baum aus
 * Teilungen, Tab-Gruppen und Tabs, dazu zwei Seitenleisten und der aktive Tab.
 *
 * Reines Datenmodell ohne DOM. Welche View in einem Tab läuft und wie sie aussieht, entscheidet
 * API v2; Angular zeichnet nur die Struktur (Bauplan 4.1, Regel 3). Der Zustand lässt sich als
 * JSON speichern, und zwar im eigenen Ordner `.mycel/`, damit Mycel und Obsidian sich nicht
 * gegenseitig das Layout überschreiben (Bauplan 7).
 */
export class WorkspaceLayout {
  readonly main: LayoutSplit;
  readonly left: LayoutDock;
  readonly right: LayoutDock;
  private active: LayoutLeaf | null = null;
  /** Zuletzt aktive Tabs, der jüngste am Ende. */
  private recent: LayoutLeaf[] = [];
  private readonly events: Emitter<LayoutEvent>;
  private readonly createId: () => string;

  private constructor(options: WorkspaceLayoutOptions, parsed?: ParsedLayout) {
    this.createId = options.createId ?? randomId;
    this.events = new Emitter(options.onListenerError);
    if (parsed) {
      this.main = parsed.main;
      this.left = parsed.left;
      this.right = parsed.right;
      this.active = parsed.active;
    } else {
      this.main = new LayoutSplit(this.createId(), null, 'vertical');
      this.left = new LayoutDock(this.createId(), 'left', false, DEFAULT_DOCK_SIZE);
      this.right = new LayoutDock(this.createId(), 'right', true, DEFAULT_DOCK_SIZE);
    }
    if (this.leaves(this.main).length === 0) this.addEmptyMainLeaf();
    this.active ??= this.leaves(this.main)[0] ?? null;
    if (this.active) this.recent = [this.active];
  }

  /** Neues Layout: ein leerer Tab im Hauptbereich, linke Seitenleiste offen, rechte zu. */
  static create(options: WorkspaceLayoutOptions = {}): WorkspaceLayout {
    return new WorkspaceLayout(options);
  }

  /** Stellt ein gespeichertes Layout wieder her; wirft `LayoutParseError` bei kaputtem JSON. */
  static fromJSON(json: unknown, options: WorkspaceLayoutOptions = {}): WorkspaceLayout {
    return new WorkspaceLayout(options, parseLayout(json));
  }

  on(listener: (event: LayoutEvent) => void): Unsubscribe {
    return this.events.on(listener);
  }

  get activeLeaf(): LayoutLeaf | null {
    return this.active;
  }

  /** Alle Tabs unterhalb eines Knotens, ohne Angabe in allen drei Wurzeln. */
  leaves(root?: LayoutSplit | LayoutTabs): LayoutLeaf[] {
    if (!root) return [this.main, this.left, this.right].flatMap((node) => this.leaves(node));
    if (root instanceof LayoutTabs) return [...root.children];
    return root.children.flatMap((child) => this.leaves(child));
  }

  getLeafById(id: string): LayoutLeaf | null {
    return this.leaves().find((leaf) => leaf.id === id) ?? null;
  }

  /** In welcher Wurzel ein Knoten hängt. */
  sideOf(node: LayoutLeaf | LayoutTabs | LayoutSplit): LayoutRootSide {
    let current: LayoutSplit | null = node instanceof LayoutLeaf ? node.parent.parent : null;
    if (node instanceof LayoutTabs) current = node.parent;
    if (node instanceof LayoutSplit) current = node;
    while (current?.parent) current = current.parent;
    if (current === this.left) return 'left';
    if (current === this.right) return 'right';
    return 'main';
  }

  /** Der zuletzt aktive Tab einer Wurzel, etwa der Notiz-Tab, während der Dateibaum aktiv ist. */
  getMostRecentLeaf(side: LayoutRootSide = 'main'): LayoutLeaf | null {
    for (let index = this.recent.length - 1; index >= 0; index--) {
      const leaf = this.recent[index];
      if (leaf && this.sideOf(leaf) === side) return leaf;
    }
    return side === 'main' ? (this.leaves(this.main)[0] ?? null) : null;
  }

  /**
   * Ein Tab im Hauptbereich zum Öffnen von Inhalten. `false`: den zuletzt aktiven wiederverwenden,
   * falls er nicht angeheftet ist; `true`/`'tab'`: neuer Tab daneben; `'split'`: neue Tab-Gruppe
   * neben dem zuletzt aktiven Tab. `'window'` (Popout) kommt später und öffnet bis dahin einen Tab.
   */
  getLeaf(mode: LeafMode = false, direction: SplitDirection = 'vertical'): LayoutLeaf {
    const base = this.getMostRecentLeaf('main') ?? this.addEmptyMainLeaf();
    if (mode === 'split') return this.splitLeaf(base, direction);
    if (mode === false && !base.view.pinned) return base;
    return this.createLeafInTabs(base.parent, base.parent.children.indexOf(base) + 1);
  }

  /** Neuer, leerer Tab in einer Tab-Gruppe; ohne Index am Ende. */
  createLeafInTabs(tabs: LayoutTabs, index = tabs.children.length): LayoutLeaf {
    const leaf = new LayoutLeaf(this.createId(), tabs, { type: EMPTY_VIEW_TYPE });
    const position = Math.max(0, Math.min(index, tabs.children.length));
    tabs.children.splice(position, 0, leaf);
    if (position <= tabs.current && tabs.children.length > 1) tabs.current++;
    this.events.emit({ type: 'leaf-added', leaf });
    this.changed();
    return leaf;
  }

  /**
   * Teilt neben einem Tab eine neue Tab-Gruppe ab, wie `createLeafBySplit` in der Plugin-API:
   * `vertical` rechts daneben, `horizontal` darunter; mit `before` links bzw. darüber.
   */
  splitLeaf(leaf: LayoutLeaf, direction: SplitDirection = 'vertical', before = false): LayoutLeaf {
    const tabs = leaf.parent;
    let split = tabs.parent;
    if (split.direction !== direction) {
      if (split.children.length === 1 && !(split instanceof LayoutDock)) {
        split.direction = direction;
      } else {
        const wrapper = new LayoutSplit(this.createId(), split, direction);
        split.children.splice(split.children.indexOf(tabs), 1, wrapper);
        wrapper.children.push(tabs);
        tabs.parent = wrapper;
        split = wrapper;
      }
    }
    const newTabs = new LayoutTabs(this.createId(), split);
    const index = split.children.indexOf(tabs) + (before ? 0 : 1);
    split.children.splice(index, 0, newTabs);
    return this.createLeafInTabs(newTabs);
  }

  /** Neuer Tab in einer Seitenleiste; `split` legt dafür eine eigene Tab-Gruppe an. */
  createDockLeaf(side: 'left' | 'right', split: boolean): LayoutLeaf {
    const dock = side === 'left' ? this.left : this.right;
    let tabs = dock.children.at(-1);
    if (split || !(tabs instanceof LayoutTabs)) {
      tabs = new LayoutTabs(this.createId(), dock);
      dock.children.push(tabs);
    }
    return this.createLeafInTabs(tabs);
  }

  setViewState(leaf: LayoutLeaf, view: ViewState): void {
    this.checkKnown(leaf);
    leaf.view = view;
    this.events.emit({ type: 'view-changed', leaf });
    this.changed();
  }

  /** Macht einen Tab aktiv und in seiner Tab-Gruppe sichtbar. */
  setActiveLeaf(leaf: LayoutLeaf): void {
    this.checkKnown(leaf);
    leaf.parent.current = leaf.parent.children.indexOf(leaf);
    this.recent = [...this.recent.filter((item) => item !== leaf), leaf];
    if (this.active !== leaf) {
      this.active = leaf;
      this.events.emit({ type: 'active-leaf-changed', leaf });
    }
    this.changed();
  }

  /**
   * Schließt einen Tab. Leere Tab-Gruppen und überflüssige Teilungen verschwinden mit; der
   * Hauptbereich behält immer mindestens einen Tab.
   */
  detachLeaf(leaf: LayoutLeaf): void {
    this.checkKnown(leaf);
    const tabs = leaf.parent;
    const side = this.sideOf(leaf);
    const index = tabs.children.indexOf(leaf);
    tabs.children.splice(index, 1);
    if (index < tabs.current || tabs.current >= tabs.children.length) {
      tabs.current = Math.max(0, tabs.current - 1);
    }
    this.recent = this.recent.filter((item) => item !== leaf);
    this.events.emit({ type: 'leaf-removed', leaf });

    if (tabs.children.length === 0) this.removeNode(tabs);
    if (side === 'main' && this.leaves(this.main).length === 0) this.addEmptyMainLeaf();

    if (this.active === leaf) {
      this.active = tabs.currentLeaf ?? this.getMostRecentLeaf(side) ?? this.getMostRecentLeaf();
      if (this.active) this.recent = [...this.recent.filter((i) => i !== this.active), this.active];
      this.events.emit({ type: 'active-leaf-changed', leaf: this.active });
    }
    this.changed();
  }

  setPinned(leaf: LayoutLeaf, pinned: boolean): void {
    this.setViewState(leaf, { ...leaf.view, pinned });
  }

  setDockCollapsed(side: 'left' | 'right', collapsed: boolean): void {
    const dock = side === 'left' ? this.left : this.right;
    if (dock.collapsed === collapsed) return;
    dock.collapsed = collapsed;
    this.changed();
  }

  /** Setzt die Breite einer Seitenleiste, begrenzt auf ein sinnvolles Maß. */
  setDockSize(side: 'left' | 'right', size: number): void {
    const dock = side === 'left' ? this.left : this.right;
    const clamped = Math.round(Math.max(MIN_DOCK_SIZE, Math.min(MAX_DOCK_SIZE, size)));
    if (dock.size === clamped) return;
    dock.size = clamped;
    this.changed();
  }

  toJSON(): LayoutJson {
    const node = (item: LayoutSplit | LayoutTabs): LayoutJson['main']['children'][number] =>
      item instanceof LayoutTabs
        ? {
            id: item.id,
            type: 'tabs',
            current: item.current,
            children: item.children.map((leaf) => ({ id: leaf.id, type: 'leaf', view: leaf.view })),
          }
        : {
            id: item.id,
            type: 'split',
            direction: item.direction,
            children: item.children.map(node),
          };
    const dock = (item: LayoutDock): LayoutJson['left'] => ({
      id: item.id,
      type: 'dock',
      collapsed: item.collapsed,
      size: item.size,
      children: item.children.map(node),
    });
    return {
      version: 1,
      main: {
        id: this.main.id,
        type: 'split',
        direction: this.main.direction,
        children: this.main.children.map(node),
      },
      left: dock(this.left),
      right: dock(this.right),
      active: this.active?.id ?? null,
    };
  }

  private addEmptyMainLeaf(): LayoutLeaf {
    let tabs = this.leaves(this.main).at(0)?.parent;
    if (!tabs) {
      tabs = new LayoutTabs(this.createId(), this.main);
      this.main.children.push(tabs);
    }
    return this.createLeafInTabs(tabs);
  }

  /** Entfernt einen leeren Knoten und räumt Teilungen mit nur einem Kind auf. */
  private removeNode(node: LayoutSplit | LayoutTabs): void {
    const parent = node.parent;
    if (!parent) return;
    parent.children.splice(parent.children.indexOf(node), 1);

    const grandparent = parent.parent;
    if (!grandparent || parent instanceof LayoutDock) return;
    if (parent.children.length === 0) {
      this.removeNode(parent);
    } else if (parent.children.length === 1) {
      const [only] = parent.children;
      if (only) this.replaceNode(parent, only);
    }
  }

  /** Setzt `replacement` an die Stelle von `node`; gleich gerichtete Teilungen verschmelzen. */
  private replaceNode(node: LayoutSplit, replacement: LayoutSplit | LayoutTabs): void {
    const parent = node.parent;
    if (!parent) return;
    const index = parent.children.indexOf(node);
    const merge = replacement instanceof LayoutSplit && replacement.direction === parent.direction;
    const items = merge ? replacement.children : [replacement];
    parent.children.splice(index, 1, ...items);
    for (const item of items) item.parent = parent;
  }

  private checkKnown(leaf: LayoutLeaf): void {
    if (!this.leaves().includes(leaf)) throw new Error(`Tab "${leaf.id}" gehört nicht zum Layout.`);
  }

  private changed(): void {
    this.events.emit({ type: 'changed' });
  }
}
