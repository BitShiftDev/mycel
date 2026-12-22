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
  /** Speichert sofort, was die View noch nicht gespeichert hat, etwa vor dem Sync. */
  flush?(): Promise<void>;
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
  /**
   * Ordnerpfad der Datei vor dem Titel (`.view-header-breadcrumbs`), damit die Kopfzeile etwas
   * sagt, was Tab und Überschrift nicht schon sagen (Bauplan 9.1, Punkt 3, Befund 1). Der Titel
   * bleibt unverändert in {@link titleEl}, Plugins lesen ihn dort.
   */
  protected readonly crumbsEl: HTMLElement;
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
    this.crumbsEl = document.createElement('span');
    this.crumbsEl.className = 'view-header-breadcrumbs';
    this.crumbsEl.hidden = true;
    titleContainerEl.append(this.crumbsEl);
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

  /**
   * Vault-relativer Pfad der Datei, die die View zeigt, für die Brotkrumen in der Kopfzeile;
   * `null` bei Views ohne Datei.
   */
  protected getHeaderPath(): string | null {
    return null;
  }

  /** Nach jeder Änderung von Titel oder Icon aufrufen; aktualisiert Kopfzeile und Tab. */
  protected updateHeader(): void {
    this.titleEl.textContent = this.getDisplayText();
    this.updateBreadcrumbs();
    this.leaf.updateHeader();
  }

  private updateBreadcrumbs(): void {
    const folders = (this.getHeaderPath() ?? '').split('/').slice(0, -1).filter(Boolean);
    this.crumbsEl.hidden = folders.length === 0;
    const document = this.crumbsEl.ownerDocument;
    this.crumbsEl.replaceChildren(
      ...folders.flatMap((name) => {
        const crumb = document.createElement('span');
        crumb.className = 'view-header-crumb';
        crumb.textContent = name;
        const separator = document.createElement('span');
        separator.className = 'view-header-crumb-separator';
        separator.setAttribute('aria-hidden', 'true');
        separator.textContent = '/';
        return [crumb, separator];
      }),
    );
  }

  protected async onOpen(): Promise<void> {
    // Für Unterklassen.
  }

  protected async onClose(): Promise<void> {
    // Für Unterklassen.
  }
}
