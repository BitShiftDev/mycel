import { VaultFile, type VaultEntry } from '@mycel/core';
import { entryLabel } from './sort-entries';

/** Was ein Eintrag von seinem Dateibaum braucht. */
export interface FileExplorerItemOwner {
  readonly document: Document;
  /** Ob der Eintrag die Datei im aktiven Tab ist. */
  isActive(entry: VaultEntry): boolean;
  /** Ein Ordner wurde auf- oder zugeklappt. */
  foldingChanged(item: FileExplorerItem): void;
  /** Ordnet das DOM seinem Eintrag zu, damit Ereignisse zurückfinden. */
  bind(selfEl: HTMLElement, item: FileExplorerItem): void;
}

interface ItemDom {
  readonly el: HTMLElement;
  readonly selfEl: HTMLElement;
  readonly innerEl: HTMLElement;
  readonly childrenEl: HTMLElement | null;
  readonly collapseEl: HTMLElement | null;
}

/**
 * Ein Eintrag im Dateibaum, mit den Klassen aus der Theme-Doku (`nav-folder`, `nav-file`,
 * `tree-item-self` …). Plugins erreichen ihn über `view.fileItems[pfad]` und ergänzen das DOM
 * (Bauplan 6.2, Stufe 3).
 *
 * Das DOM entsteht erst beim ersten Zugriff: Ein großer Vault kostet so nur, was aufgeklappt ist
 * oder was ein Plugin wirklich anfasst. Danach bleibt es dasselbe, auch beim Zuklappen und
 * Umbenennen, damit Ergänzungen von Plugins nicht verschwinden.
 */
export class FileExplorerItem {
  private dom: ItemDom | null = null;
  private folded = true;
  /** Ebene unter dem Stamm, für die Einrückung. */
  private level = 0;
  /** Die Kinder im DOM passen nicht mehr zum Vault. */
  stale = true;
  /** Kinder in Anzeigereihenfolge, Stand des letzten Zeichnens. */
  children: readonly FileExplorerItem[] = [];

  constructor(
    private readonly owner: FileExplorerItemOwner,
    readonly entry: VaultEntry,
  ) {
    if (entry.path === '/') this.folded = false;
  }

  get isFolder(): boolean {
    return !(this.entry instanceof VaultFile);
  }

  get el(): HTMLElement {
    return this.ensureDom().el;
  }

  get selfEl(): HTMLElement {
    return this.ensureDom().selfEl;
  }

  get innerEl(): HTMLElement {
    return this.ensureDom().innerEl;
  }

  /** Behälter der Kinder; `null` bei Dateien. */
  get childrenEl(): HTMLElement | null {
    return this.ensureDom().childrenEl;
  }

  get collapsed(): boolean {
    return this.isFolder && this.folded;
  }

  set collapsed(collapsed: boolean) {
    this.setCollapsed(collapsed);
  }

  /** Klappt einen Ordner auf oder zu; Dateien und der Stamm bleiben, wie sie sind. */
  setCollapsed(collapsed: boolean): void {
    if (!this.isFolder || this.entry.path === '/' || this.folded === collapsed) return;
    this.folded = collapsed;
    if (this.dom) this.applyFolding(this.dom);
    this.owner.foldingChanged(this);
  }

  get depth(): number {
    return this.level;
  }

  set depth(depth: number) {
    this.level = depth;
    this.dom?.selfEl.style.setProperty('--mycel-nav-depth', String(depth));
  }

  /** Nach dem Umbenennen: Name und Pfad nachziehen. */
  refresh(): void {
    const dom = this.dom;
    if (!dom) return;
    dom.selfEl.dataset['path'] = this.entry.path;
    dom.innerEl.textContent = entryLabel(this.entry);
    dom.selfEl.querySelector(':scope > .nav-file-tag')?.remove();
    const entry = this.entry;
    if (entry instanceof VaultFile && entry.extension !== 'md' && entry.extension !== '') {
      const tagEl = this.createElement('div', 'nav-file-tag');
      tagEl.textContent = entry.extension;
      dom.selfEl.append(tagEl);
    }
  }

  /** Markiert die Datei im aktiven Tab; ohne DOM geschieht das beim Anlegen. */
  setActive(active: boolean): void {
    this.dom?.selfEl.classList.toggle('is-active', active);
  }

  /** Markiert die Zeile als Teil einer Mehrfachauswahl. */
  setSelected(selected: boolean): void {
    if (!this.dom && !selected) return;
    this.selfEl.classList.toggle('is-selected', selected);
    this.selfEl.setAttribute('aria-selected', String(selected));
  }

  /** Ob die Zeile per Tab-Taste erreichbar ist; im Baum immer nur eine. */
  setTabbable(tabbable: boolean): void {
    if (this.dom) this.dom.selfEl.tabIndex = tabbable ? 0 : -1;
  }

  remove(): void {
    this.dom?.el.remove();
  }

  private ensureDom(): ItemDom {
    if (this.dom) return this.dom;
    const kind = this.isFolder ? 'folder' : 'file';
    const el = this.createElement('div', `tree-item nav-${kind}`);
    if (this.entry.path === '/') el.classList.add('mod-root');
    const selfEl = this.createElement('div', `tree-item-self nav-${kind}-title is-clickable`);
    selfEl.setAttribute('role', 'treeitem');
    selfEl.tabIndex = -1;
    selfEl.style.setProperty('--mycel-nav-depth', String(this.level));
    const innerEl = this.createElement('div', `tree-item-inner nav-${kind}-title-content`);

    let childrenEl: HTMLElement | null = null;
    let collapseEl: HTMLElement | null = null;
    if (this.isFolder) {
      selfEl.classList.add('mod-collapsible');
      collapseEl = this.createElement('div', 'tree-item-icon collapse-icon');
      selfEl.append(collapseEl);
      childrenEl = this.createElement('div', 'tree-item-children nav-folder-children');
      childrenEl.setAttribute('role', 'group');
    }
    // Ziehen verschiebt: Dateien wie Ordner lassen sich in einen anderen Ordner legen.
    selfEl.draggable = true;
    selfEl.append(innerEl);
    // Der Stamm hat keine sichtbare Zeile; Plugins bekommen sie trotzdem, nur nicht im Baum.
    if (this.entry.path !== '/') el.append(selfEl);

    const dom: ItemDom = { el, selfEl, innerEl, childrenEl, collapseEl };
    this.dom = dom;
    this.owner.bind(selfEl, this);
    this.refresh();
    this.setActive(this.owner.isActive(this.entry));
    if (this.isFolder) this.applyFolding(dom);
    return dom;
  }

  private applyFolding(dom: ItemDom): void {
    dom.el.classList.toggle('is-collapsed', this.folded);
    dom.collapseEl?.classList.toggle('is-collapsed', this.folded);
    dom.selfEl.setAttribute('aria-expanded', String(!this.folded));
    if (!dom.childrenEl) return;
    if (this.folded) dom.childrenEl.remove();
    else dom.el.append(dom.childrenEl);
  }

  private createElement(tag: 'div', className: string): HTMLDivElement {
    const el = this.owner.document.createElement(tag);
    el.className = className;
    return el;
  }
}
