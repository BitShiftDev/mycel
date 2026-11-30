/**
 * Zustand einer View, wie er im Layout gespeichert wird: Typ plus frei formbarer Zustand der
 * View (etwa `{ file: 'Notiz.md' }`). Namen folgen `ViewState` aus `obsidian.d.ts`.
 */
export interface ViewState {
  readonly type: string;
  readonly state?: Readonly<Record<string, unknown>>;
  /** Angeheftete Tabs werden beim Öffnen einer Datei nicht wiederverwendet. */
  readonly pinned?: boolean;
}

/** Typ der leeren View, die ein neuer Tab zeigt. */
export const EMPTY_VIEW_TYPE = 'empty';

/**
 * Richtung einer Teilung. Wie in der Plugin-API: `vertical` teilt mit senkrechter Trennlinie, die
 * Kinder stehen nebeneinander; `horizontal` stapelt sie übereinander.
 */
export type SplitDirection = 'vertical' | 'horizontal';

/** Die drei Wurzeln des Layouts: Hauptbereich und die beiden Seitenleisten. */
export type LayoutRootSide = 'main' | 'left' | 'right';

/** Breite einer Seitenleiste in Pixeln, wenn nichts gespeichert ist. */
export const DEFAULT_DOCK_SIZE = 300;

/** Ein Tab: hält genau eine View. */
export class LayoutLeaf {
  readonly type = 'leaf';
  parent: LayoutTabs;
  view: ViewState;

  constructor(
    readonly id: string,
    parent: LayoutTabs,
    view: ViewState,
  ) {
    this.parent = parent;
    this.view = view;
  }
}

/** Eine Tab-Gruppe: Tab-Leiste plus die Tabs darunter, von denen einer sichtbar ist. */
export class LayoutTabs {
  readonly type = 'tabs';
  parent: LayoutSplit;
  readonly children: LayoutLeaf[] = [];
  /** Index des sichtbaren Tabs. */
  current = 0;

  constructor(
    readonly id: string,
    parent: LayoutSplit,
  ) {
    this.parent = parent;
  }

  get currentLeaf(): LayoutLeaf | null {
    return this.children[this.current] ?? this.children[0] ?? null;
  }
}

/** Eine Teilung: Kinder nebeneinander oder übereinander. */
export class LayoutSplit {
  readonly type = 'split';
  parent: LayoutSplit | null;
  direction: SplitDirection;
  readonly children: (LayoutSplit | LayoutTabs)[] = [];

  constructor(
    readonly id: string,
    parent: LayoutSplit | null,
    direction: SplitDirection,
  ) {
    this.parent = parent;
    this.direction = direction;
  }
}

/** Eine Seitenleiste: übereinander gestapelte Tab-Gruppen, ein- und ausklappbar. */
export class LayoutDock extends LayoutSplit {
  collapsed: boolean;
  /** Breite in Pixeln. */
  size: number;

  constructor(
    id: string,
    readonly side: 'left' | 'right',
    collapsed: boolean,
    size: number,
  ) {
    super(id, null, 'horizontal');
    this.collapsed = collapsed;
    this.size = size;
  }
}

export type LayoutNode = LayoutSplit | LayoutTabs | LayoutLeaf;
