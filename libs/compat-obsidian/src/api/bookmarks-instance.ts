import { t } from '@mycel/i18n';
import {
  isFileBookmark,
  isFolderBookmark,
  isGroupBookmark,
  isSearchBookmark,
  isUrlBookmark,
  type BookmarkItem,
  type Bookmarks,
  type GroupBookmark,
  type NewBookmark,
} from '@mycel/api-v2';
import { Events } from './events';

/** Liefert den Lesezeichen-Speicher der Workbench; `null`, solange es keinen gibt. */
export type BookmarksSource = () => Bookmarks | null;

/**
 * Inoffiziell (Bauplan 6.2, Stufe 3): `app.internalPlugins.getPluginById('bookmarks').instance`.
 * Im Korpus lesen Plugins `items` und `getBookmarks()` (Another Quick Switcher, ExcaliBrain,
 * PDF++) und hören auf `changed`. Alles geht an `workbench.bookmarks`; die Einträge sind dieselben
 * Objekte, die Mycels Lesezeichen-Ansicht zeigt.
 */
export class BookmarksInstance extends Events {
  readonly id = 'bookmarks';
  readonly options: Record<string, unknown> = {};
  #store: Bookmarks | null = null;
  #unsubscribe: (() => void) | null = null;

  constructor(
    readonly name: string,
    private readonly source: BookmarksSource,
  ) {
    super();
  }

  /** Oberste Ebene der Lesezeichen, Gruppen mit `items`. */
  get items(): BookmarkItem[] {
    return this.store()?.items ?? [];
  }

  /** Alle Lesezeichen außer Gruppen. */
  getBookmarks(): BookmarkItem[] {
    return this.store()?.getBookmarks() ?? [];
  }

  addItem(item: NewBookmark | BookmarkItem, group?: GroupBookmark | null): void {
    this.requireStore().add(item, group ?? null);
  }

  /** Mehrere Einträge auf einmal, in der angegebenen Reihenfolge. */
  addItems(items: readonly (NewBookmark | BookmarkItem)[], group?: GroupBookmark | null): void {
    const store = this.requireStore();
    for (const item of items) store.add(item, group ?? null);
  }

  removeItem(item: BookmarkItem): void {
    this.store()?.remove(item);
  }

  /** Angezeigter Name eines Eintrags: eigener Titel oder ein Name aus dem Ziel. */
  getItemTitle(item: BookmarkItem): string {
    if (typeof item.title === 'string' && item.title) return item.title;
    if (isGroupBookmark(item)) return '';
    if (isFileBookmark(item) || isFolderBookmark(item)) {
      const name = item.path.slice(item.path.lastIndexOf('/') + 1);
      const base = name.endsWith('.md') ? name.slice(0, -3) : name;
      return isFileBookmark(item) && item.subpath ? `${base}${item.subpath}` : base;
    }
    if (isSearchBookmark(item)) return item.query;
    if (isUrlBookmark(item)) return item.url;
    return '';
  }

  /** Speicher der Workbench; meldet sich beim ersten Zugriff für `changed` an. */
  private store(): Bookmarks | null {
    const store = this.source();
    if (store !== this.#store) {
      this.#unsubscribe?.();
      this.#store = store;
      this.#unsubscribe = store?.on(() => this.trigger('changed')) ?? null;
    }
    return store;
  }

  private requireStore(): Bookmarks {
    const store = this.store();
    if (!store) throw new Error(t('pluginErrors.bookmarksNotLoaded'));
    return store;
  }

  override on(name: string, callback: (...data: unknown[]) => unknown, ctx?: unknown) {
    // Wer zuhört, bevor er etwas liest, soll Änderungen trotzdem erfahren.
    this.store();
    return super.on(name, callback, ctx);
  }
}
