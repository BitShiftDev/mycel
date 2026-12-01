import { type Disposable, DisposableGroup } from '../lifecycle/disposable';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';

/**
 * Eine View in einem Tab, aus Sicht des Workspace. Eigene Views und Views von Plugins sehen für
 * das Layout gleich aus (Bauplan 4.1, Regel 4); die Kompatibilitätsschicht bildet `ItemView`
 * darauf ab.
 */
export interface WorkspaceView {
  /** Wurzel der View, `.workspace-leaf-content`; der Workspace hängt sie in den Tab. */
  readonly containerEl: HTMLElement;
  getViewType(): string;
  /** Titel für Tab und Kopfzeile. */
  getDisplayText(): string;
  /** Icon-Name für den Tab. */
  getIcon(): string;
  /** Zustand zum Speichern im Layout, etwa `{ file: 'Notiz.md' }`. */
  getState(): Record<string, unknown>;
  setState(state: Readonly<Record<string, unknown>>): Promise<void>;
  /** Einmal nach dem Einhängen. */
  open(): Promise<void>;
  /** Einmal vor dem Entfernen; gibt alles frei, was die View angemeldet hat. */
  close(): Promise<void>;
  /**
   * Der Tab ist in ein anderes Fenster gewandert, etwa in ein Popout. Views, die sich das
   * Dokument gemerkt haben (Editor, Listener auf `document`), hängen sich hier um.
   */
  onDocumentChange?(document: Document): void;
}

/** Erzeugt eine View für einen Tab; registriert in der `ViewRegistry`. */
export type ViewFactory = (leaf: WorkspaceLeaf) => WorkspaceView;

/**
 * Basis für eigene Views als reines DOM mit der Strukturklasse, die Themes und Plugins kennen:
 * `.workspace-leaf-content[data-type]` mit `.view-header` und `.view-content` (Bauplan 6.3).
 * Eigene Views mit Angular-Inhalt hängen ihre Komponente in {@link contentEl}.
 */
export abstract class BaseView implements WorkspaceView {
  readonly containerEl: HTMLElement;
  readonly headerEl: HTMLElement;
  readonly titleEl: HTMLElement;
  readonly contentEl: HTMLElement;
  /** Wird in {@link close} freigegeben; für Listener, Abos und Timer der View. */
  protected readonly disposables = new DisposableGroup();

  constructor(readonly leaf: WorkspaceLeaf) {
    const document = leaf.containerEl.ownerDocument;
    this.containerEl = document.createElement('div');
    this.containerEl.className = 'workspace-leaf-content';
    this.headerEl = document.createElement('div');
    this.headerEl.className = 'view-header';
    const titleContainerEl = document.createElement('div');
    titleContainerEl.className = 'view-header-title-container';
    this.titleEl = document.createElement('div');
    this.titleEl.className = 'view-header-title';
    titleContainerEl.append(this.titleEl);
    this.headerEl.append(titleContainerEl);
    this.contentEl = document.createElement('div');
    this.contentEl.className = 'view-content';
    this.containerEl.append(this.headerEl, this.contentEl);
  }

  abstract getViewType(): string;
  abstract getDisplayText(): string;

  getIcon(): string {
    return 'file';
  }

  getState(): Record<string, unknown> {
    return {};
  }

  async setState(_state: Readonly<Record<string, unknown>>): Promise<void> {
    // Views ohne Zustand brauchen nichts zu tun.
  }

  async open(): Promise<void> {
    this.containerEl.dataset['type'] = this.getViewType();
    this.updateHeader();
    await this.onOpen();
  }

  async close(): Promise<void> {
    try {
      await this.onClose();
    } finally {
      this.disposables.dispose();
    }
  }

  /**
   * Läuft beim Schließen nach `onClose`, etwa für Hüllen der Kompatibilitätsschicht, die so lange
   * leben wie die View. Ist die View schon geschlossen, läuft `cleanup` sofort.
   */
  onClosed(cleanup: () => void): Disposable {
    return this.disposables.add(cleanup);
  }

  /**
   * Knopf rechts in der Kopfzeile (`.view-actions`), wie `ItemView.addAction`. Das Icon setzt der
   * Aufrufer, weil die View das Icon-Set nicht kennt.
   */
  addAction(
    title: string,
    callback: (event: MouseEvent) => void,
    iconEl?: Element | null,
  ): HTMLElement {
    const document = this.headerEl.ownerDocument;
    let actionsEl = this.headerEl.querySelector(':scope > .view-actions');
    if (!actionsEl) {
      actionsEl = document.createElement('div');
      actionsEl.className = 'view-actions';
      this.headerEl.append(actionsEl);
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'clickable-icon view-action';
    button.setAttribute('aria-label', title);
    if (iconEl) button.append(iconEl);
    button.addEventListener('click', callback);
    // Neue Knöpfe stehen links von den vorhandenen, wie in der Kopfzeile üblich.
    actionsEl.prepend(button);
    return button;
  }

  /** Nach jeder Änderung von Titel oder Icon aufrufen; aktualisiert Kopfzeile und Tab. */
  protected updateHeader(): void {
    this.titleEl.textContent = this.getDisplayText();
    this.leaf.updateHeader();
  }

  protected async onOpen(): Promise<void> {
    // Für Unterklassen.
  }

  protected async onClose(): Promise<void> {
    // Für Unterklassen.
  }
}
