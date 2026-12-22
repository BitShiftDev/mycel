import type { FileExplorerItem, FileExplorerView as FileExplorerRuntime } from '@mycel/api-v2';
import { wrapEntry, type TAbstractFile } from '../vault/files';
import { InternalView } from './internal-view-base';
import type { WorkspaceLeaf } from './workspace-leaf';

/** Ein Eintrag in `view.fileItems`, mit den Feldern, die Plugins lesen. */
export class FileItem {
  readonly #item: FileExplorerItem;
  readonly #view: InternalView;

  constructor(item: FileExplorerItem, view: InternalView) {
    this.#item = item;
    this.#view = view;
  }

  /** `.tree-item` */
  get el(): HTMLElement {
    return this.#item.el;
  }

  /** `.tree-item-self`, die sichtbare Zeile. */
  get selfEl(): HTMLElement {
    return this.#item.selfEl;
  }

  /** `.tree-item-inner`, der Name. */
  get innerEl(): HTMLElement {
    return this.#item.innerEl;
  }

  /** Behälter der Kinder eines Ordners. */
  get childrenEl(): HTMLElement | null {
    return this.#item.childrenEl;
  }

  get file(): TAbstractFile {
    return wrapEntry(this.#item.entry, this.#view.app.vault);
  }

  get collapsed(): boolean {
    return this.#item.collapsed;
  }

  set collapsed(collapsed: boolean) {
    this.#item.setCollapsed(collapsed);
  }

  async setCollapsed(collapsed: boolean): Promise<void> {
    this.#item.setCollapsed(collapsed);
  }
}

/**
 * Der Dateibaum, wie Plugins ihn über `leaf.view` sehen (Bauplan 6.2, Stufe 3): zusätzlich zu den
 * übrigen eigenen Views `fileItems` nach Pfad und `revealInFolder`.
 */
export class FileExplorerView extends InternalView {
  readonly #runtime: FileExplorerRuntime;
  readonly #wrappers = new WeakMap<FileExplorerItem, FileItem>();
  /** Immer der aktuelle Stand: gelesen wird erst beim Zugriff. */
  readonly fileItems: Readonly<Record<string, FileItem>>;
  /** Ausschnitt von `view.tree`: Plugins rollen darüber Einträge ins Bild. */
  readonly tree = {
    infinityScroll: {
      scrollIntoView: (item: FileItem | undefined): void => {
        item?.selfEl.scrollIntoView?.({ block: 'nearest' });
      },
    },
  };

  constructor(leaf: WorkspaceLeaf, view: FileExplorerRuntime) {
    super(leaf, view);
    this.#runtime = view;
    this.fileItems = this.#createFileItems();
  }

  /** Ob der Baum der aktiven Datei folgt; das stellt Mycel nicht über Plugins um. */
  autoRevealFile = false;

  revealInFolder(file: TAbstractFile): void {
    this.#runtime.reveal(file.path);
  }

  /** Zeigt die aktive Datei im Baum. */
  revealActiveFile(): void {
    const file = this.app.workspace.getActiveFile();
    if (file) this.revealInFolder(file);
  }

  #createFileItems(): Record<string, FileItem> {
    const wrap = (path: string | symbol): FileItem | undefined => {
      const item = typeof path === 'string' ? this.#runtime.items[path] : undefined;
      if (!item) return undefined;
      let wrapper = this.#wrappers.get(item);
      if (!wrapper) {
        wrapper = new FileItem(item, this);
        this.#wrappers.set(item, wrapper);
      }
      return wrapper;
    };
    return new Proxy(Object.create(null) as Record<string, FileItem>, {
      get: (_target, path) => wrap(path),
      // Zuweisen bleibt ohne Wirkung: Die Einträge sind eine Sicht auf den Dateibaum, und Plugins
      // schreiben ohnehin dasselbe Objekt zurück (File Explorer++).
      set: () => true,
      has: (_target, path) => wrap(path) !== undefined,
      ownKeys: () => Object.keys(this.#runtime.items),
      getOwnPropertyDescriptor: (_target, path) => {
        const value = wrap(path);
        return value && { value, enumerable: true, configurable: true, writable: false };
      },
    });
  }
}
