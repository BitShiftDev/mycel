import { t } from '@mycel/i18n';
import { Emitter, type Unsubscribe } from '../events/emitter';
import {
  DEFAULT_DOCK_SIZE,
  DEFAULT_WINDOW_BOUNDS,
  EMPTY_VIEW_TYPE,
  LayoutDock,
  LayoutLeaf,
  LayoutSplit,
  LayoutTabs,
  LayoutWindow,
  type LayoutRootSide,
  type SplitDirection,
  type ViewState,
  type WindowBounds,
} from './layout-nodes';
import {
  parseLayout,
  type LayoutJson,
  type ParsedLayout,
  type SplitJson,
  type TabsJson,
} from './layout-json';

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
  /**
   * Der Hauptbereich hat genau eine Tab-Gruppe, und eigene Fenster gibt es nicht (Handy). Was sonst
   * teilt oder ein Fenster öffnet, legt einen Tab an; geladene Layouts legt Mycel zusammen.
   */
  readonly singlePane?: boolean;
}

const MIN_DOCK_SIZE = 160;
const MAX_DOCK_SIZE = 900;
/** Kleinster Anteil, den ein Knoten beim Ändern der Größe behält. */
const MIN_SIZE = 0.05;

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function sameBounds(a: WindowBounds, b: WindowBounds): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/**
 * Das Layout-Modell des Workspace (Bauplan 5, P1: Tabs, Splits, Seitenleisten, Popout-Fenster):
 * ein Baum aus Teilungen, Tab-Gruppen und Tabs, dazu zwei Seitenleisten, eigene Fenster und der
 * aktive Tab.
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
  /** Eigene Fenster in Öffnungsreihenfolge. */
  readonly floating: LayoutWindow[];
  /**
   * Ob Pfade gelten (neue Oberfläche). Sonst bleiben Kennungen an den Tabs ohne Wirkung, damit der
   * Pfad nach dem Zurückschalten wieder da ist. Gehört zur Oberfläche und wird nicht gespeichert.
   */
  trailsEnabled = false;
  private active: LayoutLeaf | null = null;
  /** Zuletzt aktive Tabs, der jüngste am Ende. */
  private recent: LayoutLeaf[] = [];
  private readonly events: Emitter<LayoutEvent>;
  private readonly createId: () => string;
  readonly singlePane: boolean;

  private constructor(options: WorkspaceLayoutOptions, parsed?: ParsedLayout) {
    this.createId = options.createId ?? randomId;
    this.events = new Emitter(options.onListenerError);
    this.singlePane = options.singlePane ?? false;
    if (parsed) {
      if (this.singlePane) this.joinPanes(parsed);
      this.main = parsed.main;
      this.left = parsed.left;
      this.right = parsed.right;
      this.floating = this.singlePane ? [] : [...parsed.floating];
      this.active = parsed.active;
    } else {
      this.main = new LayoutSplit(this.createId(), null, 'vertical');
      this.left = new LayoutDock(this.createId(), 'left', false, DEFAULT_DOCK_SIZE);
      this.right = new LayoutDock(this.createId(), 'right', true, DEFAULT_DOCK_SIZE);
      this.floating = [];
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

  /** Alle Wurzeln: Hauptbereich, Seitenleisten und eigene Fenster. */
  roots(): LayoutSplit[] {
    return [this.main, this.left, this.right, ...this.floating];
  }

  /** Alle Tabs unterhalb eines Knotens, ohne Angabe in allen Wurzeln. */
  leaves(root?: LayoutSplit | LayoutTabs): LayoutLeaf[] {
    if (!root) return this.roots().flatMap((node) => this.leaves(node));
    if (root instanceof LayoutTabs) return [...root.children];
    return root.children.flatMap((child) => this.leaves(child));
  }

  getLeafById(id: string): LayoutLeaf | null {
    return this.leaves().find((leaf) => leaf.id === id) ?? null;
  }

  /** Teilung oder Tab-Gruppe zur ID, etwa für die Shell, die Knoten über IDs anspricht. */
  findNode(id: string): LayoutSplit | LayoutTabs | null {
    const search = (node: LayoutSplit | LayoutTabs): LayoutSplit | LayoutTabs | null => {
      if (node.id === id) return node;
      if (node instanceof LayoutTabs) return null;
      for (const child of node.children) {
        const found = search(child);
        if (found) return found;
      }
      return null;
    };
    for (const root of this.roots()) {
      const found = search(root);
      if (found) return found;
    }
    return null;
  }

  /** Die Wurzel, in der ein Knoten hängt. */
  rootOf(node: LayoutLeaf | LayoutTabs | LayoutSplit): LayoutSplit {
    let current: LayoutSplit;
    if (node instanceof LayoutLeaf) current = node.parent.parent;
    else if (node instanceof LayoutTabs) current = node.parent;
    else current = node;
    while (current.parent) current = current.parent;
    return current;
  }

  /** In welcher Wurzel ein Knoten hängt. */
  sideOf(node: LayoutLeaf | LayoutTabs | LayoutSplit): LayoutRootSide {
    const root = this.rootOf(node);
    if (root === this.left) return 'left';
    if (root === this.right) return 'right';
    if (root instanceof LayoutWindow) return 'window';
    return 'main';
  }

  /** Das eigene Fenster, in dem ein Knoten hängt; `null` im Hauptfenster. */
  windowOf(node: LayoutLeaf | LayoutTabs | LayoutSplit): LayoutWindow | null {
    const root = this.rootOf(node);
    return root instanceof LayoutWindow ? root : null;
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
   * Der zuletzt aktive Tab für Inhalte: im Hauptbereich oder in einem eigenen Fenster, nie in
   * einer Seitenleiste. Wer in einem Fenster arbeitet, öffnet Dateien dort.
   */
  getMostRecentContentLeaf(): LayoutLeaf | null {
    for (let index = this.recent.length - 1; index >= 0; index--) {
      const leaf = this.recent[index];
      if (!leaf) continue;
      const side = this.sideOf(leaf);
      if (side === 'main' || side === 'window') return leaf;
    }
    return this.leaves(this.main)[0] ?? null;
  }

  /**
   * Ein Tab zum Öffnen von Inhalten, neben dem zuletzt aktiven Inhalts-Tab. `false`: diesen
   * wiederverwenden, falls er nicht angeheftet ist; `true`/`'tab'`: neuer Tab daneben;
   * `'split'`: neue Tab-Gruppe daneben; `'window'`: neues eigenes Fenster.
   */
  getLeaf(mode: LeafMode = false, direction: SplitDirection = 'vertical'): LayoutLeaf {
    if (mode === 'window') return this.openWindow();
    if (mode === 'split' && this.singlePane) mode = 'tab';
    const base = this.getMostRecentContentLeaf() ?? this.addEmptyMainLeaf();
    if (mode === 'split') return this.splitLeaf(base, direction);
    if (mode === false && !base.view.pinned) return base;
    // Ein neuer Tab kommt hinter den Pfad, statt ihn in der Leiste zu zerreißen.
    const last = this.trailOf(base).at(-1) ?? base;
    return this.createLeafInTabs(base.parent, base.parent.children.indexOf(last) + 1);
  }

  /** Alle Tabs im Pfad eines Tabs, von links nach rechts; ohne Pfad nur der Tab selbst. */
  trailOf(leaf: LayoutLeaf): LayoutLeaf[] {
    const { trail } = leaf;
    if (!this.trailsEnabled || trail === null) return [leaf];
    return leaf.parent.children.filter((item) => item.trail === trail);
  }

  /** Der zuletzt aktive unter mehreren Tabs; war noch keiner aktiv, der letzte. */
  mostRecentOf(leaves: readonly LayoutLeaf[]): LayoutLeaf | null {
    const recent = this.recent.filter((leaf) => leaves.includes(leaf));
    return recent.at(-1) ?? leaves.at(-1) ?? null;
  }

  /**
   * Der Tab für die nächste Spalte im Pfad, rechts neben `leaf`. Was dort schon steht, gehört zu
   * einer Abzweigung, die der Nutzer gerade verlässt: Der erste Tab wird wiederverwendet, die
   * übrigen schließen. Angeheftete bleiben offen und verlassen den Pfad.
   */
  leafAfter(leaf: LayoutLeaf): LayoutLeaf {
    this.checkKnown(leaf);
    const trail = this.trailOf(leaf);
    const following = trail.slice(trail.indexOf(leaf) + 1);
    leaf.trail ??= this.createId();
    const [reused] = this.leaveTrail(following);
    if (reused) {
      for (const item of following) {
        if (item !== reused && item.trail === leaf.trail) this.removeLeaf(item);
      }
      this.changed();
      return reused;
    }
    const created = new LayoutLeaf(this.createId(), leaf.parent, { type: EMPTY_VIEW_TYPE });
    created.trail = leaf.trail;
    this.addToTabs(created, leaf.parent.children.indexOf(leaf) + 1);
    return created;
  }

  /**
   * Der Tab für eine Datei, die nicht aus dem Pfad heraus geöffnet wird, etwa über den Dateibaum:
   * wie `getLeaf(false)`, nur endet der bisherige Pfad damit. Seine übrigen Tabs schließen,
   * angeheftete bleiben als gewöhnliche Tabs offen.
   */
  leafOutsideTrail(): LayoutLeaf {
    const base = this.getMostRecentContentLeaf() ?? this.addEmptyMainLeaf();
    if (base.view.pinned) return this.getLeaf(false);
    const others = this.trailOf(base).filter((leaf) => leaf !== base);
    if (this.trailsEnabled) base.trail = null;
    for (const leaf of this.leaveTrail(others)) this.removeLeaf(leaf);
    if (others.length > 0) this.changed();
    return base;
  }

  /**
   * Ein Tab, der nicht im Layout hängt: Er wird nicht gespeichert, ist nie aktiv und zählt in
   * keiner Wurzel mit. Er verweist nur nach oben auf den Hauptbereich, damit Fragen nach seiner
   * Wurzel eine Antwort haben.
   */
  createLooseLeaf(): LayoutLeaf {
    const tabs = new LayoutTabs(this.createId(), this.main);
    const leaf = new LayoutLeaf(this.createId(), tabs, { type: EMPTY_VIEW_TYPE });
    tabs.children.push(leaf);
    return leaf;
  }

  /** Neuer, leerer Tab in einer Tab-Gruppe; ohne Index am Ende. */
  createLeafInTabs(tabs: LayoutTabs, index = tabs.children.length): LayoutLeaf {
    const leaf = new LayoutLeaf(this.createId(), tabs, { type: EMPTY_VIEW_TYPE });
    this.addToTabs(leaf, index);
    return leaf;
  }

  /**
   * Teilt neben einem Tab eine neue Tab-Gruppe ab, wie `createLeafBySplit` in der Plugin-API:
   * `vertical` rechts daneben, `horizontal` darunter; mit `before` links bzw. darüber.
   */
  splitLeaf(leaf: LayoutLeaf, direction: SplitDirection = 'vertical', before = false): LayoutLeaf {
    this.checkKnown(leaf);
    if (this.singlePane && this.rootOf(leaf) === this.main) {
      const { children } = leaf.parent;
      return this.createLeafInTabs(leaf.parent, children.indexOf(leaf) + (before ? 0 : 1));
    }
    return this.createLeafInTabs(this.insertTabsBeside(leaf.parent, direction, before));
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

  /** Öffnet ein eigenes Fenster mit einem leeren Tab. */
  openWindow(bounds: WindowBounds = DEFAULT_WINDOW_BOUNDS): LayoutLeaf {
    if (this.singlePane) return this.getLeaf('tab');
    return this.createLeafInTabs(this.addWindow(bounds));
  }

  /**
   * Verschiebt einen Tab an eine Stelle in einer Tab-Gruppe, auch in eine andere Wurzel. Der Tab
   * behält seine View; er wird sichtbar und aktiv.
   */
  moveLeaf(leaf: LayoutLeaf, target: LayoutTabs, index = target.children.length): void {
    this.checkKnown(leaf);
    this.checkKnownTabs(target);
    const source = leaf.parent;
    const from = source.children.indexOf(leaf);
    const position = source === target && from < index ? index - 1 : index;
    if (source === target && from === position) {
      this.activate(leaf);
      return;
    }
    this.takeLeaf(leaf);
    this.insertLeaf(leaf, target, position);
    this.cleanUp(source);
    this.activate(leaf);
  }

  /**
   * Legt einen Tab neben einer Tab-Gruppe ab, wie beim Ziehen an den Rand eines Bereichs:
   * `vertical` rechts, `horizontal` unten, mit `before` links bzw. oben. Ist der Tab allein in
   * dieser Gruppe, bleibt alles, wie es ist.
   */
  moveLeafBeside(
    leaf: LayoutLeaf,
    target: LayoutTabs,
    direction: SplitDirection,
    before = false,
  ): void {
    this.checkKnown(leaf);
    this.checkKnownTabs(target);
    if (this.singlePane && this.rootOf(target) === this.main) return this.moveLeaf(leaf, target);
    const source = leaf.parent;
    if (source === target && target.children.length === 1) return;
    const tabs = this.insertTabsBeside(target, direction, before);
    this.takeLeaf(leaf);
    this.insertLeaf(leaf, tabs, 0);
    this.cleanUp(source);
    this.activate(leaf);
  }

  /** Verschiebt einen Tab in ein neues eigenes Fenster. */
  moveLeafToWindow(leaf: LayoutLeaf, bounds: WindowBounds = DEFAULT_WINDOW_BOUNDS): LayoutWindow {
    this.checkKnown(leaf);
    if (this.singlePane) throw new Error(t('tabs.windowNotOpened'));
    const tabs = this.addWindow(bounds);
    const source = leaf.parent;
    this.takeLeaf(leaf);
    this.insertLeaf(leaf, tabs, 0);
    this.cleanUp(source);
    this.activate(leaf);
    return tabs.parent as LayoutWindow;
  }

  /** Schließt ein eigenes Fenster samt seinen Tabs, etwa wenn der Nutzer es schließt. */
  closeWindow(window: LayoutWindow): void {
    if (!this.floating.includes(window)) return;
    for (const leaf of this.leaves(window)) this.removeLeaf(leaf);
    const index = this.floating.indexOf(window);
    if (index >= 0) this.floating.splice(index, 1);
    this.changed();
  }

  /** Merkt sich Lage und Größe eines Fensters für den nächsten Start. */
  setWindowBounds(window: LayoutWindow, bounds: WindowBounds): void {
    if (!this.floating.includes(window) || sameBounds(window.bounds, bounds)) return;
    window.bounds = { ...bounds };
    this.changed();
  }

  /**
   * Setzt die Anteile der Kinder einer Teilung, etwa nach dem Ziehen eines Trenngriffs. Werte
   * sind relativ; zu kleine werden angehoben, damit kein Bereich ganz verschwindet.
   */
  setSizes(split: LayoutSplit, sizes: readonly number[]): void {
    if (sizes.length !== split.children.length) {
      throw new Error(
        t('internalErrors.splitChildren', { id: split.id, children: split.children.length }),
      );
    }
    const valid = sizes.map((size) => (Number.isFinite(size) && size > 0 ? size : MIN_SIZE));
    const total = valid.reduce((sum, size) => sum + size, 0);
    const normalized = valid.map((size) => Math.max(MIN_SIZE, size / total));
    if (split.children.every((child, index) => child.size === normalized[index])) return;
    split.children.forEach((child, index) => (child.size = normalized[index] ?? 1));
    this.changed();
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
    this.activate(leaf);
  }

  /**
   * Schließt einen Tab. Leere Tab-Gruppen, überflüssige Teilungen und leere Fenster verschwinden
   * mit; der Hauptbereich behält immer mindestens einen Tab.
   */
  detachLeaf(leaf: LayoutLeaf): void {
    this.checkKnown(leaf);
    this.removeLeaf(leaf);
    this.changed();
  }

  /**
   * Nimmt einen Tab aus dem Layout, ohne ihn aufzugeben: Danach verhält er sich wie einer aus
   * {@link createLooseLeaf}. Meldet `leaf-removed`; zurück geht es mit {@link adoptLeaf}.
   */
  releaseLeaf(leaf: LayoutLeaf): void {
    this.checkKnown(leaf);
    this.removeLeaf(leaf);
    leaf.trail = null;
    leaf.parent = new LayoutTabs(this.createId(), this.main);
    leaf.parent.children.push(leaf);
    this.changed();
  }

  /** Hängt einen freien Tab in eine Tab-Gruppe; er wird dort sichtbar, aber nicht aktiv. */
  adoptLeaf(leaf: LayoutLeaf, target: LayoutTabs, index = target.children.length): void {
    this.checkKnownTabs(target);
    if (this.getLeafById(leaf.id))
      throw new Error(t('internalErrors.tabAlreadyInLayout', { id: leaf.id }));
    this.insertLeaf(leaf, target, index);
    this.events.emit({ type: 'leaf-added', leaf });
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

  /**
   * Ersetzt den ganzen Inhalt durch ein gespeichertes Layout, etwa beim Laden eines
   * Arbeitsbereichs (Bauplan 5, P4: workspaces). Hauptbereich und Seitenleisten bleiben dieselben
   * Objekte; alle Tabs werden geschlossen und neu angelegt, mit neuen IDs, damit die Oberfläche
   * nichts Altes wiederverwendet. Wirft `LayoutParseError`, bevor sich etwas ändert.
   */
  replace(json: unknown): void {
    const parsed = parseLayout(json);
    if (this.singlePane) this.joinPanes(parsed);
    const removed = this.leaves();
    for (const root of [this.main, this.left, this.right]) root.children.length = 0;
    this.floating.length = 0;
    this.recent = [];
    this.active = null;
    for (const leaf of removed) this.events.emit({ type: 'leaf-removed', leaf });

    const created = new Map<LayoutLeaf, LayoutLeaf>();
    const adopt = (target: LayoutSplit, source: LayoutSplit) => {
      for (const child of source.children) {
        if (child instanceof LayoutTabs) {
          const tabs = new LayoutTabs(this.createId(), target);
          tabs.size = child.size;
          tabs.current = child.current;
          for (const leaf of child.children) {
            const copy = new LayoutLeaf(this.createId(), tabs, leaf.view);
            copy.trail = leaf.trail;
            tabs.children.push(copy);
            created.set(leaf, copy);
          }
          target.children.push(tabs);
        } else {
          const split = new LayoutSplit(this.createId(), target, child.direction);
          split.size = child.size;
          adopt(split, child);
          target.children.push(split);
        }
      }
    };
    this.main.direction = parsed.main.direction;
    adopt(this.main, parsed.main);
    for (const side of ['left', 'right'] as const) {
      this[side].collapsed = parsed[side].collapsed;
      this[side].size = parsed[side].size;
      adopt(this[side], parsed[side]);
    }
    for (const source of this.singlePane ? [] : parsed.floating) {
      const window = new LayoutWindow(this.createId(), source.bounds);
      window.direction = source.direction;
      adopt(window, source);
      this.floating.push(window);
    }
    for (const leaf of created.values()) this.events.emit({ type: 'leaf-added', leaf });

    if (this.leaves(this.main).length === 0) this.addEmptyMainLeaf();
    const active =
      (parsed.active ? created.get(parsed.active) : undefined) ?? this.leaves(this.main)[0];
    this.active = active ?? null;
    this.recent = active ? [active] : [];
    this.events.emit({ type: 'active-leaf-changed', leaf: this.active });
    this.changed();
  }

  toJSON(): LayoutJson {
    const sized = (item: LayoutSplit | LayoutTabs) => (item.size === 1 ? {} : { size: item.size });
    const node = (item: LayoutSplit | LayoutTabs): SplitJson | TabsJson =>
      item instanceof LayoutTabs
        ? {
            id: item.id,
            type: 'tabs',
            current: item.current,
            ...sized(item),
            children: item.children.map((leaf) => ({
              id: leaf.id,
              type: 'leaf',
              view: leaf.view,
              ...(leaf.trail === null ? {} : { trail: leaf.trail }),
            })),
          }
        : {
            id: item.id,
            type: 'split',
            direction: item.direction,
            ...sized(item),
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
      floating: this.floating.map((window) => ({
        id: window.id,
        type: 'window',
        direction: window.direction,
        ...window.bounds,
        children: window.children.map(node),
      })),
      active: this.active?.id ?? null,
    };
  }

  /** Alle Tabs aus Teilungen und eigenen Fenstern in eine Gruppe, der aktive bleibt sichtbar. */
  private joinPanes({ main, floating, active }: ParsedLayout): void {
    const leaves = [main, ...floating].flatMap((root) => this.leaves(root));
    const shown = active && leaves.includes(active) ? active : leaves[0]?.parent.currentLeaf;
    const tabs = new LayoutTabs(this.createId(), main);
    tabs.children.push(...leaves);
    for (const leaf of leaves) leaf.parent = tabs;
    tabs.current = shown ? leaves.indexOf(shown) : 0;
    main.children.splice(0, main.children.length, ...(leaves.length > 0 ? [tabs] : []));
  }

  private addEmptyMainLeaf(): LayoutLeaf {
    let tabs = this.leaves(this.main).at(0)?.parent;
    if (!tabs) {
      tabs = new LayoutTabs(this.createId(), this.main);
      this.main.children.push(tabs);
    }
    return this.createLeafInTabs(tabs);
  }

  /** Hängt einen neuen Tab an eine Stelle seiner Gruppe; der sichtbare Tab bleibt derselbe. */
  private addToTabs(leaf: LayoutLeaf, index: number): void {
    const tabs = leaf.parent;
    const position = Math.max(0, Math.min(index, tabs.children.length));
    tabs.children.splice(position, 0, leaf);
    if (position <= tabs.current && tabs.children.length > 1) tabs.current++;
    this.events.emit({ type: 'leaf-added', leaf });
    this.changed();
  }

  /** Löst angeheftete Tabs aus ihrem Pfad und liefert die übrigen. */
  private leaveTrail(leaves: readonly LayoutLeaf[]): LayoutLeaf[] {
    return leaves.filter((leaf) => {
      if (leaf.view.pinned) leaf.trail = null;
      return !leaf.view.pinned;
    });
  }

  /** Neues Fenster mit einer leeren Tab-Gruppe. */
  private addWindow(bounds: WindowBounds): LayoutTabs {
    const window = new LayoutWindow(this.createId(), { ...bounds });
    const tabs = new LayoutTabs(this.createId(), window);
    window.children.push(tabs);
    this.floating.push(window);
    return tabs;
  }

  /**
   * Fügt neben einer Tab-Gruppe eine neue, leere ein. Läuft die Teilung in die andere Richtung,
   * kommt eine neue Teilung dazwischen. Die beiden teilen sich den Platz der alten Gruppe.
   */
  private insertTabsBeside(
    tabs: LayoutTabs,
    direction: SplitDirection,
    before: boolean,
  ): LayoutTabs {
    let split = tabs.parent;
    if (split.direction !== direction) {
      if (split.children.length === 1 && !(split instanceof LayoutDock)) {
        split.direction = direction;
      } else {
        const wrapper = new LayoutSplit(this.createId(), split, direction);
        wrapper.size = tabs.size;
        tabs.size = 1;
        split.children.splice(split.children.indexOf(tabs), 1, wrapper);
        wrapper.children.push(tabs);
        tabs.parent = wrapper;
        split = wrapper;
      }
    }
    const newTabs = new LayoutTabs(this.createId(), split);
    tabs.size /= 2;
    newTabs.size = tabs.size;
    const index = split.children.indexOf(tabs) + (before ? 0 : 1);
    split.children.splice(index, 0, newTabs);
    return newTabs;
  }

  /** Nimmt einen Tab aus seiner Gruppe, ohne ihn zu schließen; die View läuft weiter. */
  private takeLeaf(leaf: LayoutLeaf): void {
    const tabs = leaf.parent;
    const index = tabs.children.indexOf(leaf);
    tabs.children.splice(index, 1);
    if (index < tabs.current || tabs.current >= tabs.children.length) {
      tabs.current = Math.max(0, tabs.current - 1);
    }
  }

  private insertLeaf(leaf: LayoutLeaf, tabs: LayoutTabs, index: number): void {
    const position = Math.max(0, Math.min(index, tabs.children.length));
    tabs.children.splice(position, 0, leaf);
    // Ein Pfad liegt immer in einer Gruppe; wer sie verlässt, verlässt auch ihn.
    if (leaf.parent !== tabs) leaf.trail = null;
    leaf.parent = tabs;
    tabs.current = position;
  }

  /** Räumt eine Tab-Gruppe weg, die durch Verschieben leer wurde. */
  private cleanUp(tabs: LayoutTabs): void {
    if (tabs.children.length > 0) return;
    this.removeNode(tabs);
    if (this.leaves(this.main).length === 0) this.addEmptyMainLeaf();
  }

  private activate(leaf: LayoutLeaf): void {
    leaf.parent.current = leaf.parent.children.indexOf(leaf);
    this.recent = [...this.recent.filter((item) => item !== leaf), leaf];
    if (this.active !== leaf) {
      this.active = leaf;
      this.events.emit({ type: 'active-leaf-changed', leaf });
    }
    this.changed();
  }

  /** Schließt einen Tab ohne `changed`; der Aufrufer meldet die Änderung. */
  private removeLeaf(leaf: LayoutLeaf): void {
    const tabs = leaf.parent;
    const side = this.sideOf(leaf);
    // Im Pfad geht es nach dem Schließen dorthin zurück, wo man herkam, sonst zum nächsten Tab.
    const trail = tabs.currentLeaf === leaf ? this.trailOf(leaf) : [];
    const back = trail[trail.indexOf(leaf) - 1] ?? trail[trail.indexOf(leaf) + 1];
    this.takeLeaf(leaf);
    if (back) tabs.current = tabs.children.indexOf(back);
    this.recent = this.recent.filter((item) => item !== leaf);
    this.events.emit({ type: 'leaf-removed', leaf });

    if (tabs.children.length === 0) this.removeNode(tabs);
    if (side === 'main' && this.leaves(this.main).length === 0) this.addEmptyMainLeaf();

    if (this.active === leaf) {
      this.active =
        (tabs.children.length > 0 ? tabs.currentLeaf : null) ??
        this.getMostRecentLeaf(side) ??
        this.getMostRecentContentLeaf();
      if (this.active) this.recent = [...this.recent.filter((i) => i !== this.active), this.active];
      this.events.emit({ type: 'active-leaf-changed', leaf: this.active });
    }
  }

  /**
   * Entfernt einen leeren Knoten und räumt Teilungen mit nur einem Kind auf. Ein leeres Fenster
   * verschwindet ganz; Hauptbereich und Seitenleisten bleiben.
   */
  private removeNode(node: LayoutSplit | LayoutTabs): void {
    const parent = node.parent;
    if (!parent) return;
    parent.children.splice(parent.children.indexOf(node), 1);
    this.rebalance(parent);

    if (parent instanceof LayoutWindow) {
      if (parent.children.length === 0) {
        this.floating.splice(this.floating.indexOf(parent), 1);
      }
      return;
    }
    const grandparent = parent.parent;
    if (!grandparent || parent instanceof LayoutDock) return;
    if (parent.children.length === 0) {
      this.removeNode(parent);
    } else if (parent.children.length === 1) {
      const [only] = parent.children;
      if (only) this.replaceNode(parent, only);
    }
  }

  /**
   * Nach dem Entfernen eines Kindes: Die übrigen behalten ihr Verhältnis, füllen aber wieder den
   * ganzen Platz. Ohne das bliebe etwa eine einzelne Gruppe mit Anteil 0,3 bei 30 % stehen.
   */
  private rebalance(split: LayoutSplit): void {
    const total = split.children.reduce((sum, child) => sum + child.size, 0);
    if (total <= 0 || total >= 1) return;
    for (const child of split.children) child.size /= total;
  }

  /**
   * Setzt `replacement` an die Stelle von `node` und übernimmt dessen Platz; gleich gerichtete
   * Teilungen verschmelzen, ihre Kinder teilen sich dann den Platz anteilig.
   */
  private replaceNode(node: LayoutSplit, replacement: LayoutSplit | LayoutTabs): void {
    const parent = node.parent;
    if (!parent) return;
    const index = parent.children.indexOf(node);
    const merge = replacement instanceof LayoutSplit && replacement.direction === parent.direction;
    const items = merge ? replacement.children : [replacement];
    const total = items.reduce((sum, item) => sum + item.size, 0);
    for (const item of items) {
      item.parent = parent;
      item.size = merge ? (item.size / total) * node.size : node.size;
    }
    parent.children.splice(index, 1, ...items);
  }

  private checkKnown(leaf: LayoutLeaf): void {
    if (!this.leaves().includes(leaf))
      throw new Error(t('internalErrors.tabNotInLayout', { id: leaf.id }));
  }

  private checkKnownTabs(tabs: LayoutTabs): void {
    if (this.findNode(tabs.id) !== tabs) {
      throw new Error(t('internalErrors.tabGroupNotInLayout', { id: tabs.id }));
    }
  }

  private changed(): void {
    this.events.emit({ type: 'changed' });
  }
}
