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

/**
 * Wo ein Knoten hängt: im Hauptbereich, in einer der beiden Seitenleisten oder in einem eigenen
 * Fenster (Popout).
 */
export type LayoutRootSide = 'main' | 'left' | 'right' | 'window';

/** Breite einer Seitenleiste in Pixeln, wenn nichts gespeichert ist. */
export const DEFAULT_DOCK_SIZE = 300;

/** Ein Tab: hält genau eine View. */
export class LayoutLeaf {
  readonly type = 'leaf';
  parent: LayoutTabs;
  view: ViewState;
  /**
   * Kennung des Pfads, zu dem der Tab gehört, oder `null`. Tabs einer Gruppe mit derselben Kennung
   * bilden einen Pfad: Die neue Oberfläche zeigt sie als Spalten nebeneinander, in der Reihenfolge
   * der Tabs. Klassisch sind es gewöhnliche Tabs.
   */
  trail: string | null = null;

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
  /** Anteil am Platz der Teilung, relativ zu den Geschwistern. */
  size = 1;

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
  /** Anteil am Platz der übergeordneten Teilung, relativ zu den Geschwistern. */
  size = 1;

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
  /** Bei Seitenleisten kein Anteil, sondern die Breite in Pixeln. */
  override size: number;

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

/** Lage und Größe eines eigenen Fensters in Bildschirmpixeln; ohne Lage setzt das System sie. */
export interface WindowBounds {
  readonly x?: number;
  readonly y?: number;
  readonly width: number;
  readonly height: number;
}

/** Größe eines neuen Fensters, wenn nichts anderes bekannt ist. */
export const DEFAULT_WINDOW_BOUNDS: WindowBounds = { width: 800, height: 600 };

/**
 * Ein eigenes Fenster (Popout, Bauplan 5, P1): Wurzel wie der Hauptbereich, nur in einem
 * weiteren Fenster derselben App. Mit dem letzten Tab verschwindet es.
 */
export class LayoutWindow extends LayoutSplit {
  bounds: WindowBounds;

  constructor(id: string, bounds: WindowBounds) {
    super(id, null, 'vertical');
    this.bounds = bounds;
  }
}

export type LayoutNode = LayoutSplit | LayoutTabs | LayoutLeaf;
