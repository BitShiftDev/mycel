import type { LayoutLeaf, ViewState } from '@mycel/core';
import type { IconRegistry } from '../icons/icon-registry';
import type { WorkspaceView } from '../views/view';
import { TabHeader } from './tab-header';
import type { Workspace } from './workspace';

/**
 * Ein Tab zur Laufzeit: verbindet den Knoten im Layout-Modell mit seiner View und seinem DOM.
 *
 * {@link containerEl} (`.workspace-leaf`) ist reines DOM. Die Angular-Shell hängt es nur in ihre
 * Tab-Gruppe, rendert aber nie hinein (Bauplan 4.1, Regel 3). Dasselbe gilt für den
 * {@link tabHeader}.
 */
export class WorkspaceLeaf {
  readonly containerEl: HTMLElement;
  /** Kopf des Tabs in der Tab-Leiste; der Workspace hält ihn aktuell. */
  readonly tabHeader: TabHeader;
  private currentView: WorkspaceView | null = null;
  /** Kette der View-Wechsel dieses Tabs; es läuft nie mehr als einer gleichzeitig. */
  private queue: Promise<void> = Promise.resolve();
  private pendingSwitches = 0;
  /** Dokument, in dem der Tab zuletzt hing; ändert sich beim Wechsel in ein anderes Fenster. */
  private document: Document;

  constructor(
    readonly workspace: Workspace,
    readonly model: LayoutLeaf,
    document: Document,
    icons: IconRegistry | null = null,
  ) {
    this.tabHeader = new TabHeader(document, model.id, icons);
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'workspace-leaf';
    this.containerEl.dataset['leafId'] = model.id;
    this.document = document;
  }

  /**
   * Nach dem Einhängen aufrufen: Liegt der Tab jetzt in einem anderen Fenster, erfährt die View
   * davon. Die Shell ruft das nach jedem Umhängen auf.
   */
  syncDocument(): void {
    const document = this.containerEl.ownerDocument;
    if (document === this.document) return;
    this.document = document;
    this.currentView?.onDocumentChange?.(document);
  }

  get id(): string {
    return this.model.id;
  }

  /** Die laufende View; `null`, solange die erste noch geöffnet wird. */
  get view(): WorkspaceView | null {
    return this.currentView;
  }

  /** Zustand zum Speichern: Typ und Zustand der laufenden View, sonst der aus dem Layout. */
  getViewState(): ViewState {
    const view = this.currentView;
    const pinned = this.model.view.pinned ? { pinned: true } : {};
    if (!view) return this.model.view;
    return { type: view.getViewType(), state: view.getState(), ...pinned };
  }

  /** Wechselt die View oder ihren Zustand; erfüllt sich, wenn die View bereit ist. */
  setViewState(state: ViewState): Promise<void> {
    return this.workspace.setViewState(this, state);
  }

  getDisplayText(): string {
    return this.currentView?.getDisplayText() ?? '';
  }

  /**
   * Schließt den Tab. Bei einem schon geschlossenen passiert nichts: Views und Plugins halten Tabs
   * fest und räumen oft doppelt auf.
   */
  detach(): void {
    if (!this.workspace.isOpen(this)) return;
    this.workspace.detachLeaf(this);
  }

  setPinned(pinned: boolean): void {
    this.workspace.layout.setPinned(this.model, pinned);
  }

  /** Views melden hierüber, dass sich Titel oder Icon geändert haben. */
  updateHeader(): void {
    this.workspace.notifyHeaderChange(this);
  }

  /** Wartet, bis alle angefangenen View-Wechsel abgeschlossen sind. */
  whenIdle(): Promise<void> {
    return this.queue;
  }

  /**
   * Ob der Tab noch auf die View wartet, die sein Zustand schon nennt: `getLeavesOfType` findet ihn
   * bereits unter dem neuen Typ, {@link view} liefert aber noch die alte View oder keine.
   */
  get isAwaitingView(): boolean {
    if (!this.currentView) return true;
    return this.pendingSwitches > 0 && this.currentView.getViewType() !== this.model.view.type;
  }

  /** Nur für den Workspace: reiht einen View-Wechsel ein. */
  enqueue(task: () => Promise<void>): Promise<void> {
    this.pendingSwitches++;
    const result = this.queue.then(task).finally(() => this.pendingSwitches--);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Nur für den Workspace: setzt die laufende View. */
  setView(view: WorkspaceView | null): void {
    this.currentView = view;
  }
}
