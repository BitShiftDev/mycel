import { t } from '@mycel/i18n';
import {
  normalizePath,
  VaultFile,
  VaultFolder,
  type LeafMode,
  type Vault,
  type VaultEntry,
  type VaultEvent,
} from '@mycel/core';
import { focusEditor } from '../editor/focus-editor';
import type { HoverParent } from '../hover/hover-links';
import { Keymap } from '../keymap/keymap';
import { toDisposable } from '../lifecycle/disposable';
import { createMascot, type MascotPose } from '../mascot/mascot';
import { Menu } from '../menu/menu';
import { BaseView } from '../views/view';
import type { Workbench } from '../workbench/workbench';
import { placeElements } from '../workbench/place-elements';
import type { Workspace } from '../workspace/workspace';
import type { WorkspaceLeaf } from '../workspace/workspace-leaf';
import type { FileActions } from './file-actions';
import { ExplorerDrag } from './file-explorer-drag';
import { FileExplorerItem, type FileExplorerItemOwner } from './file-explorer-item';
import { startInlineRename } from './file-explorer-rename';
import { extensionLabel } from './file-visibility';
import { FILE_VISIBILITY_TAB_ID } from './file-visibility-tab';
import { topLevelEntries } from './file-operations';
import { entryLabel, sortedChildren } from './sort-entries';

/** View-Typ des Dateibaums; derselbe Name wie das Core-Plugin, das Plugins abfragen. */
export const FILE_EXPLORER_VIEW_TYPE = 'file-explorer';

/** Quelle der Hover-Links aus dem Dateibaum; die Vorschau erscheint dort nur mit Strg bzw. ⌘. */
export const FILE_EXPLORER_HOVER_SOURCE = 'file-explorer';

export interface FileExplorerOptions {
  readonly workbench: Workbench;
  readonly vault: Vault;
  /** Löschen, Verschieben und Duplizieren samt Hinweis und Rückgängig. */
  readonly actions: FileActions;
  /** Fehler beim Öffnen und Anlegen. */
  readonly onError: (error: unknown) => void;
  /**
   * Zeigt die Seite eines Ordners. Ohne sie, oder wenn sie `false` liefert (klassische
   * Oberfläche), klappt ein Klick auf den Ordner ihn auf oder zu.
   */
  readonly openFolder?: (folder: VaultFolder, mode: LeafMode) => boolean;
}

/**
 * Der Dateibaum (Bauplan 5, P1) als reines DOM, weil Plugins ihn ergänzen: Icons vor Namen,
 * Zähler an Ordnern, eigene Klicks (Bauplan 4.1, Regel 3; Bauplan 6.2, Stufe 3).
 *
 * Anders als beim Vorbild ist der Baum ganz per Tastatur bedienbar: Pfeile wandern und klappen,
 * Eingabe öffnet, die Menütaste zeigt das Kontextmenü.
 */
export class FileExplorerView extends BaseView implements FileExplorerItemOwner {
  /** Alle Einträge des Vaults nach Pfad, der Stamm unter `/`; auch zugeklappte. */
  readonly items: Record<string, FileExplorerItem> = Object.create(null) as Record<
    string,
    FileExplorerItem
  >;
  private readonly itemsByRow = new WeakMap<Element, FileExplorerItem>();
  private readonly hoverParent: HoverParent = { hoverPopover: null };
  private activePath: string | null = null;
  private tabbable: FileExplorerItem | null = null;
  /** Gewählte Zeilen; mit mehr als einer sind sie hervorgehoben. */
  private selection = new Set<FileExplorerItem>();
  /** Ausgangspunkt für Bereiche mit Umschalt. */
  private anchor: FileExplorerItem | null = null;
  private stopRename: (() => void) | null = null;
  private renderQueued = false;
  private closed = false;
  /** Hinweis, wenn der Baum nichts zeigt, siehe {@link updateEmptyState}; sonst `null`. */
  private emptyEl: HTMLElement | null = null;
  /** Wofür {@link emptyEl} steht, damit es nur bei einer Änderung neu entsteht. */
  private emptyKey: string | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly options: FileExplorerOptions,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return FILE_EXPLORER_VIEW_TYPE;
  }

  getDisplayText(): string {
    return t('views.files');
  }

  override getIcon(): string {
    return 'folder';
  }

  get document(): Document {
    return this.contentEl.ownerDocument;
  }

  isActive(entry: VaultEntry): boolean {
    return entry.path === this.activePath;
  }

  bind(selfEl: HTMLElement, item: FileExplorerItem): void {
    this.itemsByRow.set(selfEl, item);
  }

  foldingChanged(_item: FileExplorerItem): void {
    this.render();
  }

  /**
   * Klappt die Ordner über einem Eintrag auf und holt ihn ins Bild; `false`, wenn es ihn nicht
   * gibt oder der Baum ihn verbirgt (Dateiformat ohne Unterstützung, siehe `FileVisibility`).
   */
  reveal(path: string): boolean {
    const item = this.items[normalizePath(path)];
    if (!item || !this.isShown(item.entry)) return false;
    for (let folder = item.entry.parent; folder; folder = folder.parent) {
      this.items[folder.path]?.setCollapsed(false);
    }
    this.render();
    this.makeTabbable(item);
    item.selfEl.scrollIntoView?.({ block: 'nearest' });
    return true;
  }

  /** Klappt alle Ordner zu. */
  collapseAll(): void {
    for (const item of Object.values(this.items)) item.setCollapsed(true);
  }

  protected override async onOpen(): Promise<void> {
    this.contentEl.classList.add('nav-files-container');
    this.contentEl.setAttribute('role', 'tree');
    this.contentEl.setAttribute('aria-label', t('views.files'));
    this.addNavHeader();
    const { vault } = this.options;
    const items = this.items;
    this.activePath = this.shownPath();
    for (const entry of [vault.root, ...vault.allEntries()]) this.addItem(entry);
    this.disposables.add(toDisposable(vault.on((event) => this.handleVault(event))));
    this.disposables.add(toDisposable(this.leaf.workspace.on(() => this.followActiveFile())));
    this.disposables.add(
      toDisposable(this.options.workbench.fileVisibility.onChange(() => this.visibilityChanged())),
    );
    this.listen();
    this.disposables.add(
      toDisposable(
        new ExplorerDrag({
          contentEl: this.contentEl,
          itemOfEvent: (event) => this.itemOfEvent(event),
          itemOfPath: (path) => this.items[path],
          get root() {
            return items['/'];
          },
          entriesToDrag: (item) => this.entriesToDrag(item),
          dropProblem: (entries, folder) => this.dropProblem(entries, folder),
          drop: (entries, folder) => void this.options.actions.move(entries, folder),
        }).attach(),
      ),
    );
    const root = this.items['/'];
    if (root) this.contentEl.append(root.el);
    this.render();
    this.updateEmptyState();
  }

  protected override async onClose(): Promise<void> {
    this.closed = true;
    this.stopRename?.();
    this.hoverParent.hoverPopover?.hide();
  }

  private addItem(entry: VaultEntry): void {
    this.items[entry.path] ??= new FileExplorerItem(this, entry);
  }

  private markStale(path: string): void {
    const item = this.items[path];
    if (item) item.stale = true;
  }

  /** Der Baum folgt dem Vault; gezeichnet wird gesammelt nach dem laufenden Ablauf. */
  private handleVault(event: VaultEvent): void {
    const { entry } = event;
    switch (event.type) {
      case 'modify':
        return;
      case 'create':
        this.addItem(entry);
        this.updateEmptyState();
        break;
      case 'delete': {
        const item = this.items[entry.path];
        if (item) {
          this.selection.delete(item);
          if (this.anchor === item) this.anchor = null;
          item.remove();
        }
        delete this.items[entry.path];
        this.updateEmptyState();
        break;
      }
      case 'rename': {
        const item = this.items[event.oldPath];
        if (item?.entry !== entry) return;
        delete this.items[event.oldPath];
        this.items[entry.path] = item;
        item.refresh();
        this.markStale(parentPath(event.oldPath));
        // Eine neue Endung kann eine Datei ein- oder ausblenden.
        this.updateEmptyState();
        break;
      }
    }
    if (entry.parent) this.markStale(entry.parent.path);
    this.queueRender();
  }

  /** Andere Dateiformate sichtbar: Jeder Ordner sortiert seine Kinder neu. */
  private visibilityChanged(): void {
    for (const item of Object.values(this.items)) if (item.isFolder) item.stale = true;
    const shown = this.options.workbench.fileVisibility.filter();
    const isHidden = (item: FileExplorerItem) =>
      item.entry instanceof VaultFile && !shown(item.entry);
    // Verborgene Zeilen fallen aus der Auswahl, sonst löschte Entf etwas, das man nicht sieht.
    this.setSelection([...this.selection].filter((item) => !isHidden(item)));
    if (this.anchor && isHidden(this.anchor)) this.anchor = null;
    this.updateEmptyState();
    this.queueRender();
  }

  private isShown(entry: VaultEntry): boolean {
    return !(entry instanceof VaultFile) || this.options.workbench.fileVisibility.isShown(entry);
  }

  private queueRender(): void {
    if (this.renderQueued) return;
    this.renderQueued = true;
    queueMicrotask(() => {
      this.renderQueued = false;
      this.render();
    });
  }

  /** Bringt das DOM aller aufgeklappten Ordner auf den Stand des Vaults. */
  private render(): void {
    if (this.closed) return;
    const root = this.items['/'];
    if (!root) return;
    this.renderFolder(root, 0, this.options.workbench.fileVisibility.filter());
    const visible = this.visibleItems();
    if (!this.tabbable || !visible.includes(this.tabbable)) this.makeTabbable(visible[0] ?? null);
  }

  /** `shown` sagt, welche Dateien der Baum zeigt; Ordner stehen immer da. */
  private renderFolder(
    folder: FileExplorerItem,
    depth: number,
    shown: (file: VaultFile) => boolean,
  ): void {
    const { entry, childrenEl } = folder;
    if (!(entry instanceof VaultFolder) || !childrenEl || folder.collapsed) return;
    if (folder.stale) {
      folder.stale = false;
      folder.children = sortedChildren(entry)
        .filter((child) => !(child instanceof VaultFile) || shown(child))
        .map((child) => this.items[child.path])
        .filter((item): item is FileExplorerItem => item !== undefined);
      placeElements(
        childrenEl,
        folder.children.map((item) => item.el),
        (el) => el.classList.contains('tree-item'),
      );
    }
    for (const child of folder.children) {
      child.depth = depth;
      if (child.isFolder) this.renderFolder(child, depth + 1, shown);
    }
  }

  /** Die Zeilen, die man gerade sehen kann, von oben nach unten. */
  private visibleItems(): FileExplorerItem[] {
    const result: FileExplorerItem[] = [];
    const walk = (folder: FileExplorerItem) => {
      for (const child of folder.children) {
        result.push(child);
        if (child.isFolder && !child.collapsed) walk(child);
      }
    };
    const root = this.items['/'];
    if (root) walk(root);
    return result;
  }

  private makeTabbable(item: FileExplorerItem | null): void {
    this.tabbable?.setTabbable(false);
    this.tabbable = item;
    item?.setTabbable(true);
  }

  /** Was der aktive Tab zeigt: eine Datei oder die Seite eines Ordners. */
  private shownPath(): string | null {
    const { workspace } = this.leaf;
    return workspace.getActiveFile() ?? workspace.getActiveFolder();
  }

  private followActiveFile(): void {
    const path = this.shownPath();
    if (path === this.activePath) return;
    if (this.activePath !== null) this.items[this.activePath]?.setActive(false);
    this.activePath = path;
    if (path !== null) this.items[path]?.setActive(true);
  }

  /** Der Eintrag, zu dessen Zeile das Ziel eines Ereignisses gehört. */
  private itemOfEvent(event: Event): FileExplorerItem | null {
    const target = event.target as Node | null;
    const el = target && 'closest' in target ? (target as Element) : target?.parentElement;
    const row = el?.closest('.tree-item-self');
    return row ? (this.itemsByRow.get(row) ?? null) : null;
  }

  private listen(): void {
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      listener: (event: HTMLElementEventMap[K]) => void,
    ) => {
      this.contentEl.addEventListener(type, listener);
      this.disposables.add(toDisposable(() => this.contentEl.removeEventListener(type, listener)));
    };
    on('click', (event) => {
      const item = this.itemOfEvent(event);
      if (!item) {
        // Ein Klick auf freie Fläche hebt die Auswahl auf.
        if (event.target === this.contentEl) this.setSelection([]);
        return;
      }
      this.makeTabbable(item);
      if (event.shiftKey) {
        // Umschalt wählt einen Bereich, Umschalt mit Strg bzw. ⌘ schaltet einen Eintrag um.
        if (Keymap.isModEvent(event)) this.toggleSelection(item);
        else this.selectRange(item);
        return;
      }
      this.setSelection([item]);
      this.anchor = item;
      this.activate(item, event);
    });
    on('auxclick', (event) => {
      const item = this.itemOfEvent(event);
      if (event.button === 1 && item && !item.isFolder) this.activate(item, event);
    });
    on('focusin', (event) => {
      const item = this.itemOfEvent(event);
      if (item && event.target === item.selfEl) this.makeTabbable(item);
    });
    on('keydown', (event) => this.handleKey(event));
    on('contextmenu', (event) => this.showMenu(event));
    on('mouseover', (event) => this.preview(event));
  }

  /**
   * Dateien öffnen, Ordner klappen; mit Strg bzw. ⌘ oder mittlerer Taste in einem neuen Tab. Gibt es
   * Ordnerseiten, öffnet der Name die Seite und klappt den Ordner auf; der Pfeil und ein zweiter
   * Klick klappen wie sonst.
   */
  private activate(item: FileExplorerItem, event: MouseEvent | KeyboardEvent): void {
    const { entry } = item;
    const mode = Keymap.isModEvent(event);
    if (!(entry instanceof VaultFolder)) {
      this.openPath(entry.path, mode);
      return;
    }
    const target = event.target as Element | null;
    const onArrow = Boolean(target?.closest?.('.collapse-icon'));
    const isShown = mode === false && entry.path === this.activePath;
    if (onArrow || isShown || !this.options.openFolder?.(entry, mode)) {
      item.setCollapsed(!item.collapsed);
    } else if (mode === false) {
      item.setCollapsed(false);
    }
  }

  private openPath(
    path: string,
    mode: Parameters<WorkspaceLeaf['workspace']['openFile']>[1],
  ): void {
    // Formate ohne Ansicht, die die Einstellungen einblenden, öffnet das Standardprogramm.
    this.leaf.workspace.showFile(path, mode).catch(this.options.onError);
  }

  /** Neben die offene Datei: in der neuen Oberfläche als Spalte im Pfad, sonst als Teilung. */
  private openBeside(path: string): void {
    const { workspace } = this.leaf;
    if (!workspace.trailsEnabled) this.openPath(path, 'split');
    else workspace.followFile(path).catch(this.options.onError);
  }

  // --- Auswahl ---------------------------------------------------------------------------

  private setSelection(items: Iterable<FileExplorerItem>): void {
    const next = new Set(items);
    for (const item of this.selection) if (!next.has(item)) item.setSelected(false);
    this.selection = next;
    // Eine einzelne Auswahl ist der Fokus selbst und braucht keine eigene Hervorhebung.
    for (const item of next) item.setSelected(next.size > 1);
  }

  private toggleSelection(item: FileExplorerItem): void {
    const next = new Set(this.selection);
    if (!next.delete(item)) next.add(item);
    this.setSelection(next);
    this.anchor ??= item;
  }

  private selectRange(to: FileExplorerItem): void {
    const visible = this.visibleItems();
    const from = this.anchor && visible.includes(this.anchor) ? this.anchor : to;
    const [start, end] = [visible.indexOf(from), visible.indexOf(to)].sort((a, b) => a - b);
    this.anchor = from;
    this.setSelection(visible.slice(start, (end ?? 0) + 1));
  }

  /** Die gewählten Einträge; ohne Auswahl der, auf dem der Fokus liegt. */
  private selectedEntries(): VaultEntry[] {
    const items =
      this.selection.size > 0 ? [...this.selection] : this.tabbable ? [this.tabbable] : [];
    return topLevelEntries(items.map((item) => item.entry));
  }

  /** Was beim Ziehen von `item` mitwandert: die Auswahl, wenn `item` dazugehört. */
  private entriesToDrag(item: FileExplorerItem): VaultEntry[] {
    if (!this.selection.has(item) || this.selection.size < 2) {
      this.setSelection([item]);
      return [item.entry];
    }
    return topLevelEntries([...this.selection].map((selected) => selected.entry));
  }

  private dropProblem(entries: readonly VaultEntry[], folder: VaultFolder): string | null {
    for (const entry of entries) {
      const problem = this.options.actions.operations.moveProblem(entry, folder);
      if (problem) return problem;
    }
    return null;
  }

  // --- Tastatur --------------------------------------------------------------------------

  private handleKey(event: KeyboardEvent): void {
    const item = this.itemOfEvent(event);
    // Nur die Zeile selbst: In Eingabefeldern, die Plugins hineinsetzen, gehören die Tasten dem Feld.
    if (!item || event.altKey || event.target !== item.selfEl) return;
    // Tasten gelten der Zeile mit dem Fokus, auch wenn die Auswahl woanders war.
    if (!this.selection.has(item)) {
      this.setSelection([item]);
      this.anchor = item;
    }
    const visible = this.visibleItems();
    const index = visible.indexOf(item);
    let next: FileExplorerItem | undefined;
    switch (event.key) {
      case 'ArrowDown':
        next = visible[index + 1];
        break;
      case 'ArrowUp':
        next = visible[index - 1];
        break;
      case 'Home':
        next = visible[0];
        break;
      case 'End':
        next = visible.at(-1);
        break;
      case 'ArrowRight':
        if (item.collapsed) item.setCollapsed(false);
        else if (item.isFolder) next = item.children[0];
        break;
      case 'ArrowLeft':
        if (item.isFolder && !item.collapsed) item.setCollapsed(true);
        else next = visible.find((other) => other.entry === item.entry.parent);
        break;
      case 'Enter':
      case ' ':
        this.activate(item, event);
        break;
      case 'F2':
        this.rename(item);
        break;
      case 'Delete':
        void this.deleteSelection();
        break;
      case 'Backspace':
        // Auf dem Mac heißt Entfernen ⌘+Rücktaste.
        if (!event.metaKey) return;
        void this.deleteSelection();
        break;
      case 'Escape':
        if (this.selection.size < 2) return;
        this.setSelection([item]);
        break;
      case 'a':
        if (!Keymap.isModEvent(event)) return;
        this.setSelection(visible);
        break;
      default:
        return;
    }
    event.preventDefault();
    if (!next) return;
    if (event.shiftKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      this.selectRange(next);
    } else if (event.key !== 'Enter' && event.key !== ' ') {
      this.setSelection([next]);
      this.anchor = next;
    }
    this.makeTabbable(next);
    next.selfEl.focus();
  }

  // --- Umbenennen, Anlegen, Löschen --------------------------------------------------------

  /** Setzt die Zeile des Eintrags in den Umbenennen-Modus; `false`, wenn es ihn nicht gibt. */
  renameEntry(path: string): boolean {
    const item = this.items[normalizePath(path)];
    if (!item || !this.reveal(path)) return false;
    this.rename(item);
    return true;
  }

  private rename(item: FileExplorerItem): void {
    const { entry } = item;
    if (entry.path === '/') return;
    this.stopRename?.();
    const { actions } = this.options;
    const isNote = entry instanceof VaultFile && entry.extension === 'md';
    const label = entryLabel(entry);
    const extension = isNote ? '.md' : '';
    // Bei Dateien mit Endung ist nur der Name davor vorab markiert; die Endung bleibt im Blick.
    const selectLength =
      entry instanceof VaultFile && !isNote && entry.extension !== ''
        ? entry.basename.length
        : label.length;
    const fullName = (value: string) => `${value}${extension}`;
    const finish = () => {
      this.stopRename = null;
      this.reveal(entry.path);
      const active = this.document.activeElement;
      if (!active || active === this.document.body || this.contentEl.contains(active)) {
        this.makeTabbable(item);
        item.selfEl.focus();
      }
    };
    this.stopRename = startInlineRename(item, {
      value: label,
      selectLength,
      problem: (value) => actions.operations.renameProblem(entry, fullName(value)),
      commit: (value) => void actions.rename(entry, fullName(value)).then(finish),
      cancel: (problem) => {
        if (problem) this.options.onError(new Error(problem));
        finish();
      },
    });
  }

  /** Löscht die Auswahl (oder den fokussierten Eintrag) und lässt den Fokus im Baum bleiben. */
  private async deleteSelection(): Promise<void> {
    const entries = this.selectedEntries();
    if (entries.length === 0) return;
    const visible = this.visibleItems();
    const gone = new Set(entries);
    const indices = entries.map((entry) => visible.findIndex((item) => item.entry === entry));
    const after = visible.slice(Math.max(...indices) + 1).find((item) => !gone.has(item.entry));
    const before = visible
      .slice(0, Math.min(...indices))
      .reverse()
      .find((item) => !gone.has(item.entry));
    const hadFocus = this.contentEl.contains(this.document.activeElement);
    if (!(await this.options.actions.trash(entries))) return;
    this.setSelection([]);
    const neighbour = after ?? before;
    if (hadFocus && neighbour && this.items[neighbour.entry.path] === neighbour) {
      this.makeTabbable(neighbour);
      neighbour.selfEl.focus();
    }
  }

  /**
   * Knopfleiste über dem Baum (`.nav-header > .nav-buttons-container`): Neue Notiz, Neuer Ordner
   * und Alle zuklappen sind sonst nur im Rechtsklickmenü zu finden (Bauplan 9.1, Punkt 3,
   * Befund 2). Sie liegt außerhalb von `.view-content`, bleibt also beim Scrollen stehen.
   */
  private addNavHeader(): void {
    const { workbench } = this.options;
    const document = this.document;
    const headerEl = document.createElement('div');
    headerEl.className = 'nav-header';
    const buttonsEl = document.createElement('div');
    buttonsEl.className = 'nav-buttons-container';
    const actions: [string, string, () => void][] = [
      [
        'Neue Notiz',
        'file-plus',
        () => void this.createNote(this.targetFolder()).catch(this.options.onError),
      ],
      [
        'Neuer Ordner',
        'folder-plus',
        () => void this.createFolder(this.targetFolder()).catch(this.options.onError),
      ],
      ['Alle Ordner zuklappen', 'chevrons-down-up', () => this.collapseAll()],
    ];
    for (const [label, icon, run] of actions) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'clickable-icon nav-action-button';
      button.setAttribute('aria-label', label);
      const svg = workbench.icons.createElement(document, icon);
      if (svg) button.append(svg);
      button.addEventListener('click', run);
      buttonsEl.append(button);
    }
    headerEl.append(buttonsEl);
    this.containerEl.insertBefore(headerEl, this.contentEl);
  }

  /**
   * Hinweis, wenn der Baum nichts zeigt (Bauplan 1, Grundsatz 5: Rückmeldung statt leerer Fläche,
   * `docs/maskottchen/README.md`). Zwei Fälle:
   *
   * - Der Vault hat gar keine Einträge: Myko schläft, darunter „Neue Notiz“.
   * - Im Stamm liegen nur Dateien in ausgeblendeten Formaten (`FileVisibility`): Myko staunt, der
   *   Satz nennt Zahl und Formate, der Knopf öffnet den Tab „Dateibaum“. Ohne ihn sähe der Vault
   *   leer aus, obwohl er es nicht ist. Ordner stehen immer da, mit einem gibt es den Fall nicht.
   *
   * Das Element hängt als letztes Kind an `containerEl`, hinter `.nav-files-container`, und nur in
   * diesen Fällen; sobald etwas zu sehen ist, verschwindet es wieder. So bleiben `contentEl`,
   * `fileItems` und die Reihenfolge der Kinder, die Plugins kennen, unberührt, und ein Vault mit
   * sichtbaren Einträgen hat genau das DOM wie zuvor. Unter die Knopfleiste rückt es per CSS
   * (`file-explorer.css`); die freie Fläche darunter bleibt Ziel für Rechtsklick und Ablegen.
   */
  private updateEmptyState(): void {
    const { children } = this.options.vault.root;
    const shown = this.options.workbench.fileVisibility.filter();
    const hidden =
      children.length > 0 && children.every((entry) => entry instanceof VaultFile && !shown(entry))
        ? (children as VaultFile[])
        : null;
    const key = children.length === 0 ? 'empty' : hidden ? hiddenFilesKey(hidden) : null;
    if (key === this.emptyKey) return;
    this.emptyEl?.remove();
    this.emptyEl = null;
    this.emptyKey = key;
    if (key === null) return;
    const emptyEl = hidden ? this.hiddenFilesHint(hidden) : this.emptyVaultHint();
    this.containerEl.append(emptyEl);
    this.emptyEl = emptyEl;
  }

  private emptyVaultHint(): HTMLElement {
    const button = this.hintButton('Neue Notiz', () => {
      void this.createNote(this.options.vault.root).catch(this.options.onError);
    });
    return this.hint(
      'schlaeft',
      'Der Vault ist noch leer.',
      'Jede Notiz wird eine Markdown-Datei im Vault-Ordner.',
      button,
    );
  }

  private hiddenFilesHint(files: readonly VaultFile[]): HTMLElement {
    const extensions = new Set(files.map((file) => file.extension.toLowerCase()));
    const formats = extensionSummary(files);
    const title =
      files.length === 1
        ? 'Eine Datei ist ausgeblendet.'
        : `${files.length} Dateien sind ausgeblendet.`;
    // „Selbst“, weil „Mit Standardprogramm öffnen“ sie trotzdem öffnen kann, sobald sie sichtbar sind.
    const text =
      extensions.size > 1
        ? `Im Vault liegen nur Formate, die Mycel nicht selbst öffnet: ${formats}.`
        : `Im Vault liegen nur Dateien im Format ${formats}, das Mycel nicht selbst öffnet.`;
    // Ohne Einstellungsdialog (Tests, eingebettete Nutzung) fehlt der Knopf statt ins Leere zu gehen.
    const dialog = this.options.workbench.settingsDialog;
    const button = dialog
      ? this.hintButton('Formate einblenden …', () => {
          if (dialog.isOpen) dialog.openTab(FILE_VISIBILITY_TAB_ID);
          else dialog.open(FILE_VISIBILITY_TAB_ID);
        })
      : null;
    const hintEl = this.hint('staunt', title, text, button);
    hintEl.classList.add('mod-hidden-files');
    return hintEl;
  }

  private hint(
    pose: MascotPose,
    title: string,
    text: string,
    button: HTMLButtonElement | null,
  ): HTMLElement {
    const document = this.document;
    const hintEl = document.createElement('div');
    hintEl.className = 'mycel-file-explorer-empty mycel-pane-empty';
    const titleEl = document.createElement('p');
    titleEl.className = 'mycel-pane-empty-title';
    titleEl.textContent = title;
    const textEl = document.createElement('p');
    textEl.textContent = text;
    hintEl.append(createMascot(document, { pose }), titleEl, textEl);
    if (button) hintEl.append(button);
    return hintEl;
  }

  private hintButton(label: string, run: () => void): HTMLButtonElement {
    const button = this.document.createElement('button');
    button.type = 'button';
    button.className = 'mod-cta';
    button.textContent = label;
    button.addEventListener('click', run);
    return button;
  }

  /** Ordner für neue Einträge aus der Knopfleiste: der gewählte Ordner, sonst dessen Ordner. */
  private targetFolder(): VaultFolder {
    const [entry] = this.selectedEntries();
    if (entry instanceof VaultFolder) return entry;
    return entry?.parent ?? this.options.vault.root;
  }

  private async createFolder(parent: VaultFolder): Promise<void> {
    const folder = await this.options.actions.operations.createFolder(parent);
    // Wie im Dateimanager: Der neue Ordner steht gleich im Umbenennen-Modus.
    if (this.renameEntry(folder.path)) return;
    this.reveal(folder.path);
  }

  // --- Kontextmenü ------------------------------------------------------------------------

  /** Rechtsklick auf eine Zeile oder die freie Fläche (dann gilt der Stamm). */
  private showMenu(event: MouseEvent): void {
    const row = this.itemOfEvent(event);
    const item = row ?? this.items['/'];
    if (!item) return;
    // Ein Rechtsklick außerhalb der Auswahl gilt nur dem Eintrag darunter.
    if (row && !this.selection.has(row)) this.setSelection([row]);
    const { entry } = item;
    const { workbench, actions } = this.options;
    const menu = new Menu(workbench.icons);
    const many = row !== null && this.selection.size > 1 ? this.selectedEntries() : null;
    if (many) {
      menu
        .addItem({
          title: t('menu.items', { count: many.length }),
          label: true,
          onClick: () => undefined,
        })
        .addItem({
          title: t('menu.moveTo'),
          icon: 'folder-open',
          onClick: () => actions.chooseFolderAndMove(many),
        })
        .addSeparator();
      // Beiträge von Plugins (`files-menu`), über der Löschen-Zeile wie beim einzelnen Eintrag.
      workbench.fileMenus.contributeMany(menu, {
        entries: many,
        source: 'file-explorer-context-menu',
      });
      menu.addSeparator().addItem({
        title: t('menu.moveToTrash'),
        icon: 'trash',
        warning: true,
        onClick: () => void this.deleteSelection(),
      });
      menu.showAtMouseEvent(event);
      return;
    }
    if (entry instanceof VaultFile) {
      menu
        .addItem({
          title: t('menu.openInNewTab'),
          icon: 'plus',
          onClick: () => this.openPath(entry.path, 'tab'),
        })
        .addItem({
          title: t('menu.openToTheRight'),
          icon: 'columns-2',
          onClick: () => this.openBeside(entry.path),
        })
        .addSeparator();
    } else if (entry instanceof VaultFolder) {
      menu
        .addItem({
          title: t('commands.newNote'),
          icon: 'file-plus',
          onClick: () => void this.createNote(entry).catch(this.options.onError),
        })
        .addItem({
          title: t('commands.newFolder'),
          icon: 'folder-plus',
          onClick: () => void this.createFolder(entry).catch(this.options.onError),
        })
        .addItem({
          title: t('menu.collapseFolders'),
          icon: 'chevrons-down-up',
          onClick: () => this.collapseAll(),
        });
      if (entry.path !== '/') menu.addSeparator();
    }
    if (entry.path !== '/') {
      menu
        .addItem({ title: t('common.rename'), icon: 'pencil', onClick: () => this.rename(item) })
        .addItem({
          title: t('menu.moveTo'),
          icon: 'folder-open',
          onClick: () => actions.chooseFolderAndMove([entry]),
        });
      if (entry instanceof VaultFile) {
        menu.addItem({
          title: t('menu.duplicate'),
          icon: 'copy',
          onClick: () => void this.duplicate(entry),
        });
      }
      menu.addSeparator();
      if (entry instanceof VaultFile) {
        menu.addItem({
          title: t('menu.copyWikiLink'),
          icon: 'link',
          onClick: () => this.copyText(wikiLink(entry)),
        });
      }
      menu.addItem({
        title: t('menu.copyPath'),
        icon: 'link',
        onClick: () => this.copyText(entry.path),
      });
      // Der Stamm ist keine Datei, zu der Plugins etwas beitragen könnten.
      workbench.fileMenus.contribute(menu, { entry, source: 'file-explorer-context-menu' });
      menu.addSeparator().addItem({
        title: t('menu.moveToTrash'),
        icon: 'trash',
        warning: true,
        onClick: () => void this.deleteSelection(),
      });
    }
    menu.showAtMouseEvent(event);
  }

  private copyText(text: string): void {
    this.document.defaultView?.navigator.clipboard.writeText(text).catch(this.options.onError);
  }

  private async duplicate(file: VaultFile): Promise<void> {
    const copy = await this.options.actions.duplicate(file);
    if (copy) this.reveal(copy.path);
  }

  private async createNote(folder: VaultFolder): Promise<void> {
    const file = await this.options.actions.operations.createNote(folder);
    this.reveal(file.path);
    focusEditor(await this.leaf.workspace.showFile(file.path));
  }

  /** Seitenvorschau der Datei, wenn Strg bzw. ⌘ gedrückt ist (Bauplan 5, P2). */
  private preview(event: MouseEvent): void {
    const item = this.itemOfEvent(event);
    if (!item || item.isFolder) return;
    this.options.workbench.hoverLinks.trigger({
      event,
      source: FILE_EXPLORER_HOVER_SOURCE,
      hoverParent: this.hoverParent,
      targetEl: item.selfEl,
      linktext: item.entry.path,
      sourcePath: '',
    });
  }
}

/**
 * Zeigt einen Eintrag im Dateibaum: Seitenleiste aufklappen, Ordner öffnen, Zeile ins Bild holen.
 * `false`, wenn es den Eintrag nicht gibt.
 */
export async function revealInFileExplorer(workspace: Workspace, path: string): Promise<boolean> {
  const leaf = await workspace.ensureDockLeaf('left', FILE_EXPLORER_VIEW_TYPE);
  await leaf.whenIdle();
  workspace.revealLeaf(leaf);
  return leaf.view instanceof FileExplorerView && leaf.view.reveal(path);
}

/** Link auf eine Datei, wie ihn der Editor einfügt; Anhänge als Einbettung. */
function wikiLink(file: VaultFile): string {
  const embed = file.extension === 'md' ? '' : '!';
  return `${embed}[[${file.path.replace(/\.md$/i, '')}]]`;
}

/** Setzt einen Eintrag im Dateibaum in den Umbenennen-Modus (Seitenleiste auf, Zeile im Bild). */
export async function renameInFileExplorer(workspace: Workspace, path: string): Promise<boolean> {
  const leaf = await workspace.ensureDockLeaf('left', FILE_EXPLORER_VIEW_TYPE);
  await leaf.whenIdle();
  workspace.revealLeaf(leaf);
  return leaf.view instanceof FileExplorerView && leaf.view.renameEntry(path);
}

function parentPath(path: string): string {
  const index = path.lastIndexOf('/');
  return index < 0 ? '/' : path.slice(0, index);
}

/** Schlüssel des Hinweises auf ausgeblendete Dateien: ändert sich mit Zahl oder Formaten. */
function hiddenFilesKey(files: readonly VaultFile[]): string {
  return `hidden:${files.length}:${extensionSummary(files)}`;
}

/** Die häufigsten Formate als Text, höchstens drei: „.docx, .xlsx und 2 weitere“. */
function extensionSummary(files: readonly VaultFile[]): string {
  const counts = new Map<string, number>();
  for (const file of files) {
    const key = file.extension.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const labels = [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([extension]) => extensionLabel(extension));
  if (labels.length <= 3) {
    return labels.length === 1
      ? labels[0]!
      : `${labels.slice(0, -1).join(', ')} und ${labels.at(-1)}`;
  }
  return `${labels.slice(0, 3).join(', ')} und ${labels.length - 3} weitere`;
}
