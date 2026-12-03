import type { LayoutWindow, WorkspaceLayout } from '@mycel/api-v2';
import { Events } from '../api/events';

/**
 * Knoten des Workspace-Baums, wie `obsidian.d.ts` sie deklariert (Bauplan 6.2, Stufe 2). Plugins
 * nutzen sie vor allem für zwei Fragen: Liegt ein Tab in einer Seitenleiste
 * (`leaf.getRoot() === workspace.leftSplit`)? In welchem Fenster liegt er
 * (`leaf.getContainer().doc`)? Dazu Ein- und Ausklappen der Seitenleisten.
 *
 * Mycel bildet nur die Wurzeln ab: Hauptbereich, beide Seitenleisten, eigene Fenster. Innere
 * Teilungen und Tab-Gruppen als eigene Objekte fehlen noch.
 */
export abstract class WorkspaceItem extends Events {
  /** Die Wurzel, in der der Knoten hängt: Hauptbereich, Seitenleiste oder eigenes Fenster. */
  abstract getRoot(): WorkspaceItem;

  /** Der Bereich mit Fenster und Dokument, in dem der Knoten hängt. */
  abstract getContainer(): WorkspaceContainer;
}

export abstract class WorkspaceParent extends WorkspaceItem {}

export class WorkspaceSplit extends WorkspaceParent {
  constructor(readonly containerEl: HTMLElement) {
    super();
  }

  getRoot(): WorkspaceItem {
    return this;
  }

  getContainer(): WorkspaceContainer {
    throw new Error('Diese Teilung gehört zu keinem Fenster.');
  }
}

export class WorkspaceTabs extends WorkspaceParent {
  getRoot(): WorkspaceItem {
    return this;
  }

  getContainer(): WorkspaceContainer {
    throw new Error('Diese Tab-Gruppe gehört zu keinem Fenster.');
  }
}

/** Ein Bereich mit eigenem Fenster und Dokument: der Hauptbereich oder ein eigenes Fenster. */
export abstract class WorkspaceContainer extends WorkspaceSplit {
  abstract get win(): Window;
  abstract get doc(): Document;

  override getContainer(): WorkspaceContainer {
    return this;
  }
}

/** Der Hauptbereich im Hauptfenster (`workspace.rootSplit`). */
export class WorkspaceRoot extends WorkspaceContainer {
  constructor(
    containerEl: HTMLElement,
    readonly doc: Document,
  ) {
    super(containerEl);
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
