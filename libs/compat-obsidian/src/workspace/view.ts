import type { Scope } from '@mycel/api-v2';
import { t } from '@mycel/i18n';
import type { App } from '../api/app';
import { Component } from '../api/component';
import { setIcon } from '../api/icons';
import { createElement } from '../dom/create-element';
import type { TFile } from '../vault/files';
import { appOfLeaf } from './leaf-context';
import type { WorkspaceLeaf } from './workspace-leaf';

/** Was `View.setState` ausfüllt, wie `ViewStateResult` in `obsidian.d.ts`. */
export interface ViewStateResult {
  history: boolean;
}

/** Text im Tab, wenn eine Datei-View noch keine Datei hat. */
const NO_FILE_TEXT = t('tabs.noFileTitle');

/**
 * Basis aller Views von Plugins (Bauplan 6.2, Stufe 1). Reines DOM mit der Strukturklasse
 * `.workspace-leaf-content`, die Themes kennen (Bauplan 6.3); Angular rendert nie hinein
 * (Bauplan 4.1, Regel 3). Der Workspace öffnet und schließt sie über `PluginViewHost`.
 */
export abstract class View extends Component {
  app: App;
  icon = '';
  /** Ob der Tab beim Öffnen von Links wiederverwendet werden darf. */
  navigation = false;
  leaf: WorkspaceLeaf;
  containerEl: HTMLElement;
  /** Eigene Tastenkürzel der View; wird aktiv, solange die View den Fokus hat. */
  scope: Scope | null = null;

  constructor(leaf: WorkspaceLeaf) {
    super();
    this.leaf = leaf;
    this.app = appOfLeaf(leaf);
    this.containerEl = createElement(
      leaf.containerEl.ownerDocument,
      'div',
      'workspace-leaf-content',
    );
  }

  abstract getViewType(): string;
  abstract getDisplayText(): string;

  protected async onOpen(): Promise<void> {}

  protected async onClose(): Promise<void> {}

  getState(): Record<string, unknown> {
    return {};
  }

  async setState(_state: unknown, _result: ViewStateResult): Promise<void> {}

  getEphemeralState(): Record<string, unknown> {
    return {};
  }

  setEphemeralState(_state: unknown): void {}

  getIcon(): string {
    return this.icon;
  }

  onResize(): void {}

  onPaneMenu(_menu: unknown, _source: string): void {}
}

/**
 * View mit Kopfzeile und Inhaltsbereich: `.view-header` mit Titel und Aktionen, darunter
 * `.view-content` als {@link contentEl}, wie Themes und Plugins es erwarten (Bauplan 6.3).
 */
export abstract class ItemView extends View {
  contentEl: HTMLElement;
  /** Inoffiziell (Bauplan 6.2, Stufe 3): der Titel in der Kopfzeile. */
  declare titleEl: HTMLElement;
  /**
   * Inoffiziell: Kopfzeile, Titelbereich und Aktionsknöpfe. Plugins hängen dort eigene Elemente
   * an, Hover Editor etwa ein Icon zum Ziehen, und brechen sonst schon beim Laden der View ab.
   */
  declare headerEl: HTMLElement;
  declare titleContainerEl: HTMLElement;
  declare actionsEl: HTMLElement;

  constructor(leaf: WorkspaceLeaf) {
    super(leaf);
    const document = this.containerEl.ownerDocument;
    const headerEl = createElement(document, 'div', {
      cls: 'view-header',
      parent: this.containerEl,
    });
    const titleContainerEl = createElement(document, 'div', {
      cls: 'view-header-title-container',
      parent: headerEl,
    });
    const titleEl = createElement(document, 'div', {
      cls: 'view-header-title',
      parent: titleContainerEl,
    });
    const actionsEl = createElement(document, 'div', { cls: 'view-actions', parent: headerEl });
    // Eine Unterklasse mit eigenen Elementen (etwa als Getter) behält ihre.
    const own = { headerEl, titleContainerEl, titleEl, actionsEl };
    for (const [name, el] of Object.entries(own)) {
      if (!(name in this)) Object.assign(this, { [name]: el });
    }
    this.contentEl = createElement(document, 'div', {
      cls: 'view-content',
      parent: this.containerEl,
    });
  }

  /** Knopf rechts in der Kopfzeile; neue Knöpfe stehen links von den vorhandenen. */
  addAction(icon: string, title: string, callback: (evt: MouseEvent) => unknown): HTMLElement {
    const actionsEl =
      this.actionsEl ?? this.containerEl.querySelector(':scope > .view-header > .view-actions');
    const button = createElement(this.containerEl.ownerDocument, 'button', {
      cls: 'clickable-icon view-action',
      attr: { 'aria-label': title, type: 'button' },
    });
    setIcon(button, icon);
    button.addEventListener('click', (evt) => callback(evt));
    actionsEl?.prepend(button);
    return button;
  }
}

/**
 * View, die eine Datei zeigt. Der Zustand `{ file: Pfad }` kommt aus dem Layout; beim Wechsel ruft
 * die View erst `onUnloadFile` für die alte, dann `onLoadFile` für die neue Datei.
 */
export abstract class FileView extends ItemView {
  allowNoFile = false;
  file: TFile | null = null;
  override navigation = true;

  getDisplayText(): string {
    return this.file?.basename ?? NO_FILE_TEXT;
  }

  override getState(): Record<string, unknown> {
    return this.file ? { file: this.file.path } : {};
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const path = (state as { file?: unknown } | null)?.file;
    if (typeof path === 'string') {
      const file = this.app.vault.getFileByPath(path);
      if (file !== this.file) await switchFile(this, file);
    }
    await super.setState(state, result);
  }

  async onLoadFile(_file: TFile): Promise<void> {}

  async onUnloadFile(_file: TFile): Promise<void> {}

  /** Die gezeigte Datei wurde umbenannt; der Titel folgt von selbst. */
  async onRename(_file: TFile): Promise<void> {}

  canAcceptExtension(_extension: string): boolean {
    return false;
  }
}

/** Außerhalb der Klasse, damit Plugins sie nicht versehentlich überschreiben. */
async function switchFile(view: FileView, file: TFile | null): Promise<void> {
  const previous = view.file;
  if (previous) await view.onUnloadFile(previous);
  view.file = file;
  if (file) await view.onLoadFile(file);
}
